import { test, expect } from "@playwright/test";
import publicIndex from "../../generated/public-guides.json";
const indexed = process.env.HOWDOI_PUBLIC_RELEASE === "true" && process.env.VERCEL_ENV !== "preview";
const hasPublishedGuides = (publicIndex as { publication_status: string }[]).some(g => g.publication_status === "published");
const routes = ["/", "/howdoi", "/guides", "/build-with-me", "/about", "/editorial-policy", "/website-privacy", "/terms", "/contact"];
for (const route of routes) {
  test(`${route}: readable, English, one H1, no horizontal overflow`, async ({ page }) => {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("h1")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    if (route === "/" && !await navigation.isVisible()) {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
    }
    await expect(navigation).toBeVisible();
    if (route === "/") {
      const robots = indexed ? "index,follow" : "noindex,nofollow,noarchive";
      expect(response?.headers()["x-robots-tag"]).toBe(robots);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", robots);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://howdoi.id.vn/");
      await expect(navigation.getByText("Sample report", { exact: true })).toBeVisible();
    }
  });
}
test("Cart Check serves approved files in both release modes", async ({ request }) => {
  const assets = [
    ["styles.css", "text/css"],
    ["pilot.js", "text/javascript"], ["sample-report.pdf", "application/pdf"],
    ["fonts/dm-sans.woff2", "font/woff2"], ["media/paprika.webp", "image/webp"],
    ...[1, 2, 3, 4, 5].map(n => [`media/page${n}.webp`, "image/webp"])
  ];
  for (const [file, type] of assets) {
    const response = await request.get(`/cart-check/${file}`);
    expect(response.status(), file).toBe(200);
    expect(response.headers()["content-type"]).toContain(type);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["x-robots-tag"]).toContain("noindex");
    if (file === "sample-report.pdf") {
      const pdf = (await response.body()).toString("latin1");
      expect(pdf.startsWith("%PDF-")).toBe(true);
      expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(5);
    }
  }
  const redirect = await request.get("/cart-check/index.html", { maxRedirects: 0 });
  expect(redirect.status()).toBe(308);
  expect(redirect.headers()["location"]).toBe("/");
  for (const file of [
    "package.json", "fonts/dm-sans-LICENSE.txt", "media/missing.webp", "media/page6.webp",
    "review/cost.mjs", "review/README.md", "review/scope.example.json", "review/capture.json"
  ]) {
    expect((await request.get(`/cart-check/${file}`)).status()).toBe(404);
  }
});
test("the Cart Check backend is ready and does not take orders", async ({ request }) => {
  const result = await request.get("/api/cart-check/status");
  expect(result.status()).toBe(200);
  expect(result.headers()["cache-control"]).toContain("no-store");
  expect(await result.json()).toEqual({ service: "Cart Check", status: "ready", ordersOpen: false });
  expect((await request.post("/api/cart-check/status")).status()).toBe(405);
});
test("the homepage opens the sample report without leaving the site", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "View sample report", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Sample report" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Download PDF" })).toHaveAttribute("href", "/cart-check/sample-report.pdf");
  const report = dialog.getByRole("img");
  await expect(report).toHaveAttribute("src", /\/cart-check\/media\//);
  await expect.poll(() => report.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "PDF pages" }).click();
  for (let number = 1; number <= 5; number++) {
    if (number > 1) await dialog.locator("#next-page").click();
    const image = dialog.locator(".viewer-body img");
    await expect(image).toHaveJSProperty("src", new URL(`/cart-check/media/page${number}.webp`, page.url()).href);
    await image.evaluate(img => (img as HTMLImageElement).decode());
  }
  await expect(dialog.locator("#next-page")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
test("library, shareable search and clearing filters", async ({ page }) => {
  await page.goto("/guides");
  if (!hasPublishedGuides) await expect(page.getByRole("heading", { name: "Good guides take a little groundwork." })).toBeVisible();
  await page.getByLabel("Find a tool or task").fill("zz-no-matching-tool-183749");
  await page.getByRole("button", { name: "Search guides" }).click();
  await expect(page).toHaveURL(/q=zz-no-matching-tool-183749/);
  await expect(page.getByText("No guides found. Try another tool name or clear your filters.")).toBeVisible();
  await page.getByRole("link", { name: "Clear your filters", exact: true }).click();
  await expect(page).toHaveURL(/\/guides$/);
});
test("disabled project form and closed backend boundary", async ({ page, request }) => {
  await page.goto("/build-with-me?source=../../untrusted");
  await expect(page.getByRole("button", { name: "Send project brief" })).toBeDisabled();
  await expect(page.getByLabel("Email", { exact: true })).toBeDisabled();
  await expect(page.locator('input[name="source_guide"]')).toHaveCount(0);
  const response = await request.post("/api/project-enquiries", { data: { name: "Synthetic test" } });
  expect(response.status()).toBe(503); expect((await response.json()).success).toBe(false);
});
test("unpublished routes stay unavailable and sitemap contains no draft fixture", async ({ request }) => {
  expect((await request.get("/guides/__unpublished-fixture__")).status()).toBe(404);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).not.toContain("synthetic-test"); expect(sitemap).not.toContain("needs-human-review");
});
test("keyboard skip link reaches main content", async ({ page }) => {
  await page.goto("/"); await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter"); await expect(page.locator("#main-content")).toBeFocused();
});
test("new pages do not request ads or trackers", async ({ page }) => {
  const external: string[] = [];
  page.on("request", request => { if (!request.url().startsWith("http://127.0.0.1:3000") && !request.url().startsWith("data:")) external.push(request.url()); });
  await page.goto("/"); await page.goto("/build-with-me");
  expect(external).toEqual([]);
});
test("core reading works with JavaScript disabled", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage(); await page.goto("http://127.0.0.1:3000/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Catch cart issues before your customers do\./);
  await page.goto("http://127.0.0.1:3000/howdoi");
  await expect(page.getByRole("heading", { name: /From GitHub to your/ })).toBeVisible();
  await page.getByRole("link", { name: "Browse guides", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Start with a useful tool." })).toBeVisible();
  await context.close();
});
test("important legacy URLs are retained without unrelated redirects", async ({ request }) => {
  for (const path of ["/legacy", "/huong-dan", "/projects", "/support", "/support/cho-con", "/privacy", "/privacy/cho-con"]) {
    const response = await request.get(path); expect(response.status(), path).toBe(200);
  }
});
test("capture rebuild review screenshots", async ({ page }, testInfo) => {
  await page.goto("/"); await page.screenshot({ path: testInfo.outputPath("homepage.png"), fullPage: true });
  await page.goto("/build-with-me"); await page.screenshot({ path: testInfo.outputPath("build-with-me.png"), fullPage: true });
});
