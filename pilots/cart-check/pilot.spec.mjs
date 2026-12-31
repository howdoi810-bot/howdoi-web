import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.beforeEach(async ({ page, baseURL }) => {
  const issues = [];
  page.on("pageerror", error => issues.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") issues.push(message.text());
  });
  await page.route("**/*", route => {
    const url = route.request().url();
    if (new URL(url).origin === baseURL && route.request().method() === "GET") return route.continue();
    issues.push(url.slice(0, 80));
    return route.abort();
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  page.issues = issues;
});

test.afterEach(async ({ page }) => {
  expect(page.issues).toEqual([]);
});

test("the sample report matches the measured drawer and checkout edges", async ({ page }) => {
  await page.getByLabel("Cobalt", { exact: true }).click();
  await expect(page.locator(".photo img")).toHaveAttribute("src", /cobalt.webp/);
  await page.getByLabel("Paprika", { exact: true }).click();
  await page.locator("#add").click();
  const measure = () => page.locator("#screen").evaluate(screen => {
    // CSS transforms scale the demo to fit the surrounding page.
    const bounds = screen.getBoundingClientRect();
    const edge = screen.querySelector("#checkout").getBoundingClientRect().right;
    return [screen.clientWidth, screen.clientHeight, screen.querySelector("#bag").offsetWidth,
      Math.round((edge - bounds.left) * screen.clientWidth / bounds.width)];
  });
  for (const [width, height] of [[360, 800], [390, 844], [430, 932]]) {
    await page.locator(".tabs button").filter({ hasText: String(width) }).click();
    await expect(page.locator("#selected")).toHaveText("Paprika");
    await expect(page.locator("#finding-title")).toHaveText(width === 360 ? "Clipped subtotal" : "Subtotal visible");
    await expect.poll(measure).toEqual([width, height, 388, 376]);
  }
  await page.getByRole("button", { name: "Try 360 px" }).click();
  await page.getByRole("button", { name: "Show adjustment" }).click();
  await expect.poll(measure).toEqual([360, 800, 360, 348]);
  await page.locator("#checkout").click();
  await expect(page.locator("#stop")).toContainText("disabled");
  await page.getByRole("button", { name: "Show original" }).click();
  await expect.poll(measure).toEqual([360, 800, 388, 376]);
  await page.locator("#remove").click();
  await expect(page.locator("#choice")).toHaveText("Paprika");
  await page.locator("#inspect").click();
  await expect(page.locator("#bag")).toBeVisible();
  await page.locator("#reset").click();
  await expect(page.locator("#choice")).toHaveText("Paprika");
  await expect(page.locator("#bag")).toBeHidden();
});

async function answerFit(page, answers = ["us", "yes", "one"]) {
  for (const [i, value] of answers.entries()) {
    await expect(page.locator("#fit-step")).toHaveText("Step " + (i + 1) + " of 3");
    await page.locator('#brief input[value="' + value + '"]').check();
    await page.locator("#fit-next").click();
  }
}

async function fillProduct(page) {
  await page.locator("#brief-url").fill("https://shop.example.com/products/bottle");
  await page.locator("#brief-variant").fill("Paprika, 24 oz");
  await page.locator("#brief-price").fill("38.5");
}

test("three steps support keyboard and back, and exclude work outside the US pilot", async ({ page }) => {
  await page.locator("[data-brief]").first().click();
  const next = page.locator("#fit-next");
  await expect(next).toBeDisabled();
  await expect(page.locator("#brief")).toContainText("Orders are closed");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await next.click();
  await expect(next).toBeDisabled();
  await page.locator("#fit-prev").click();
  await expect(page.locator('[value="us"]')).toBeChecked();
  for (const [market, permission, scope, reason] of [
    ["au", "yes", "one", "Australian"],
    ["other", "yes", "one", "USD"],
    ["us", "no", "one", "permission"],
    ["us", "yes", "special", "one-time"],
    ["us", "yes", "more", "Checkout"],
  ]) {
    await answerFit(page, [market, permission, scope]);
    await expect(page.locator("#answer")).toHaveText("Outside the pilot scope");
    await expect(page.locator("#reason")).toContainText(reason);
    await expect(page.locator("#request")).toBeHidden();
    await page.locator("#edit").click();
  }
  await page.keyboard.press("Escape");
  await expect(page.locator("#brief")).toBeHidden();
});

test("a qualified brief is reviewed, editable, and exported only on this device", async ({ page }) => {
  const requests = [];
  page.on("request", request => requests.push(request.url()));
  await page.locator("[data-brief]").first().click();
  await answerFit(page);
  await fillProduct(page);
  await page.locator("#brief-concern").fill("Is the price visible?");
  await page.locator("#brief-review").click();
  await expect(page.locator("#review-price")).toHaveText("US$38.50");
  await expect(page.locator("#review-concern")).toHaveText("Is the price visible?");
  await page.locator("#brief-edit").click();
  await page.locator("#brief-variant").fill("Cobalt – Large");
  await page.locator("#brief-price").press("Enter");
  await expect(page.locator("#review-variant")).toHaveText("Cobalt – Large");
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
  await page.locator("#copy").click();
  await expect(page.locator("#status")).toContainText("selected");
  const text = await page.locator("#draft").evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd));
  for (const detail of ["US$119", "shop.example.com/products/bottle", "Cobalt – Large", "US$38.50", "Is the price visible?", "Vietnam"]) {
    expect(text).toContain(detail);
  }
  expect(text).not.toContain("Paprika");
  const download = page.waitForEvent("download");
  await page.locator("#save").click();
  const result = await download;
  expect(result.suggestedFilename()).toBe("cart-check-brief.txt");
  expect(await readFile(await result.path(), "utf8")).toBe(text);
  await page.keyboard.press("Escape");
  await expect(page.locator("#brief")).toBeHidden();
  await expect(page.locator("#draft")).toHaveValue("");
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});

test("the brief rejects unsafe links, private details and invalid prices without fetching", async ({ page }) => {
  await page.locator("[data-brief]").first().click();
  await answerFit(page);
  const review = page.locator("#brief-review");
  await review.click();
  const link = page.locator("#brief-url");
  await expect(link).toBeFocused();
  await expect(link).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#variant-error")).toContainText("option");
  await fillProduct(page);
  for (const value of [
    "http://shop.example.com/products/cap", "https://localhost/cap", "https://store.local/cap",
    "https://192.168.1.2/cap", "https://[::1]/cap", "https://name:pass@store.com/cap",
    "https://shop.com/products/a?token=abc", "https://shop.com/a#detail", "https://shop.com/secret/a",
    "https://shop.com/product/%3Ftoken%3Dtest", "https://shop.com/preview/cap", "https://shop.com/",
  ]) {
    await link.fill(value);
    await link.press("Enter");
    await expect(page.locator("#url-error")).not.toBeEmpty();
    await expect(page.locator("#brief-preview")).toBeHidden();
  }
  await fillProduct(page);
  for (const value of ["0", "-20", "12.345", "3e2"]) {
    await page.locator("#brief-price").fill(value);
    await review.click();
    await expect(page.locator("#price-error")).toContainText("USD");
  }
  await page.locator("#brief-price").fill("$1,239.95");
  await page.locator("#brief-concern").fill("user@example.com");
  await review.click();
  await expect(page.locator("#brief-concern")).toBeFocused();
  await page.locator("#brief-concern").fill("");
  await review.click();
  await expect(page.locator("#review-price")).toHaveText("US$1239.95");
  await expect(page.locator("#review-concern")).toBeHidden();
});

test("320 px form keeps work on back, confirms discard and clears the local draft", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const open = page.locator("[data-brief]").last();
  await open.click();
  const dialog = page.locator("#brief");
  const fits = async () => expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await fits();
  await answerFit(page);
  await fillProduct(page);
  await fits();
  await page.locator("#edit").click();
  await answerFit(page);
  await expect(page.locator("#brief-variant")).toHaveValue("Paprika, 24 oz");
  await page.locator("#brief-review").click();
  await fits();
  await page.keyboard.press("Escape");
  await expect(page.locator("#fit-discard")).toBeVisible();
  await page.locator("#fit-keep").click();
  await expect(page.locator("#review-price")).toHaveText("US$38.50");
  await page.locator("#dismiss").click();
  await page.locator("#fit-clear").click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#brief-url")).toHaveValue("");
  await expect(page.locator("#review-url")).toBeEmpty();
  await open.click();
  await expect(page.locator("#fit-next")).toBeDisabled();
  await expect(dialog.locator("input:checked")).toHaveCount(0);
});

test("page fits narrow screens, navigation works and both links serve a PDF", async ({ page, request }) => {
  for (const width of [320, 390, 430, 521, 768, 871, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("link", { name: "FAQ" }).click();
  await expect(page).toHaveURL(/#faq$/);
  await page.getByText("Can I book a review today?").click();
  await expect(page.getByText(/Orders are closed during/)).toBeVisible();
  const links = page.locator('a[href="sample-report.pdf"]');
  await expect(links).toHaveCount(2);
  const pdf = await request.get(await links.first().getAttribute("href"));
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  const content = (await pdf.body()).toString("latin1");
  expect(content.startsWith("%PDF-")).toBe(true);
  // Chromium writes each page as a separate object in the sample PDF.
  expect(content.match(/\/Type\s*\/Page\b/g)).toHaveLength(5);
});

test("sample viewer navigates, zooms, downloads and returns focus", async ({ page }) => {
  await page.getByText("View sample report").click();
  await expect(page.locator("#viewer")).toBeVisible();
  await page.getByRole("button", { name: "PDF pages" }).click();
  const image = page.locator(".viewer-body img");
  const previous = page.locator("#prev-page");
  const next = page.locator("#next-page");
  async function expectPage(number) {
    await expect(page.locator("#counter")).toHaveText(number + " of 5");
    await expect(image).toHaveJSProperty("src", new URL("media/page" + number + ".webp", page.url()).href);
    await expect(image).toHaveAttribute("alt", /\S/);
    await image.evaluate(img => img.decode());
    expect(await image.evaluate(img => [img.naturalWidth, img.naturalHeight])).toEqual([1020, 1320]);
    await expect(previous).toBeEnabled({ enabled: number > 1 });
    await expect(next).toBeEnabled({ enabled: number < 5 });
  }
  await page.keyboard.press("ArrowLeft");
  await expectPage(1);
  await page.keyboard.press("ArrowRight");
  await expectPage(2);
  for (const number of [3, 4, 5]) {
    await next.click();
    await expectPage(number);
  }
  await page.keyboard.press("ArrowRight");
  await expectPage(5);
  await page.locator("#zoom").click();
  await expect(page.locator("#zoom")).toHaveText("Zoom out");
  await previous.click();
  await expectPage(4);
  await expect(page.locator("#zoom")).toHaveText("Zoom in");
  await page.keyboard.press("ArrowLeft");
  await expectPage(3);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PDF" }).click();
  expect((await download).suggestedFilename()).toBe("Cart-Check-sample.pdf");
  await page.keyboard.press("Escape");
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(page.getByText("View sample report")).toBeFocused();
});

test("guided demo can be paused, advanced, replayed and dismissed", async ({ page }) => {
  await page.locator("#tour-start").click();
  await page.locator("#pause").click();
  await expect(page.locator("#pause")).toHaveText("Resume");
  await page.locator("#next").click();
  await expect(page.locator("#bag")).toHaveClass(/clipped/);
  for (const size of [390, 430, 360, 360]) {
    await page.locator("#next").click();
    await expect(page.locator("#step-count")).toContainText(String(size));
  }
  await expect(page.locator("#bag")).toHaveClass(/adjusted/);
  await page.getByText("Replay").click();
  await expect(page.locator("#step-count")).toContainText("1 / 6");
  await page.locator("#end").click();
  await expect(page.locator("#tour")).toBeHidden();
  await page.locator("#inspect").click();
  await expect(page.locator("#bag")).toHaveClass(/clipped/);
});

test("sample evidence, developer handoff and store fit work in one visit", async ({ page }) => {
  const open = page.getByRole("button", { name: "View sample report" });
  await open.click();
  const viewer = page.locator("#viewer");
  const original = viewer.locator(".comparison-options button");
  for (const [index, width, verdict, edge] of [
    [0, "360", "Clipped", "16 px past"],
    [1, "390", "Visible", "14 px inside"],
    [2, "430", "Visible", "54 px inside"],
  ]) {
    await original.nth(index).click();
    await expect(original.nth(index)).toHaveAttribute("aria-pressed", "true");
    await expect(viewer.locator("#example-label")).toContainText(width);
    await expect(viewer.locator("#verdict")).toHaveText(verdict);
    await expect(viewer.locator("#measurement")).toContainText(edge);
    await expect(viewer.locator(".crop img:visible")).toHaveAttribute("src", "media/bag" + width + ".webp");
  }
  await viewer.locator("#compare").click();
  await expect(viewer.locator("#measurement")).toContainText("12 px inside");
  await expect(viewer.locator(".crop img:visible")).toHaveAttribute("src", "media/fixed360.webp");
  await viewer.locator("#compare").click();
  await expect(viewer.locator("#measurement")).toContainText("16 px past");
  await viewer.getByRole("button", { name: "Developer notes" }).click();
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
  await viewer.locator("#copy-notes").click();
  const notes = viewer.locator("#fallback-notes");
  await expect(notes).toBeFocused();
  await expect(notes).toHaveValue(/388 px drawer/);
  await viewer.locator("#report-fit").click();
  await expect(viewer).toBeHidden();
  await expect(page.locator("#brief")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
});

test("tour controls stay in reach and restore the shopper’s cart on exit", async ({ page }) => {
  for (const [width, height] of [[320, 568], [720, 340], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await page.locator("#reset").click();
    await page.locator(".tabs button").nth(1).click();
    await page.getByLabel("Cobalt", { exact: true }).click();
    await page.locator("#inspect").click();
    await expect(page.locator("#bag")).toBeVisible();
    await expect(page.locator("#detail")).toContainText("390 px");
    await page.locator("#tour-start").click();
    await page.locator("#pause").click();
    for (let i = 1; i <= 6; i++) {
      await expect(page.locator("#step-count")).toContainText(i + " / 6");
      const clipped = await page.locator("#tour button:visible").evaluateAll(buttons => buttons.filter(button => {
        const rect = button.getBoundingClientRect();
        return rect.top < 0 || rect.left < 0 || rect.right > innerWidth || rect.bottom > innerHeight;
      }).map(button => button.id));
      expect(clipped).toEqual([]);
      await page.locator("#next").click();
    }
    await expect(page.locator("#pause")).toHaveText("Pause");
    await page.keyboard.press("Escape");
    await expect(page.locator("#tour-start")).toBeFocused();
    await expect(page.locator("#selected")).toHaveText("Cobalt");
    await expect(page.locator("#bag")).toBeVisible();
    await expect(page.locator("#detail")).toContainText("390 px");
  }
});

test("the sample PDF and service details remain accessible with scripts off", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 320, height: 568 } });
  try {
    await page.goto(baseURL);
    await expect(page.getByRole("link", { name: "Download sample PDF" })).toHaveAttribute("href", "sample-report.pdf");
    await expect(page.locator("#tour-start")).toBeHidden();
    await expect(page.locator("#demo")).toBeHidden();
    await expect(page.locator("#pricing")).toBeVisible();
    await page.getByText("Can I book a review today?").click();
    await expect(page.getByText(/Orders are closed during/)).toBeVisible();
  } finally {
    await page.close();
  }
});
