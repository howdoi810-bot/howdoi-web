import { expect, test, type Page } from "@playwright/test";

const api = "/api/cart-check";

async function expectFits(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

test("the closed storefront exposes only its public configuration and customer links", async ({ page }) => {
  const config = page.waitForResponse(response => response.url().endsWith(api + "/config"));
  await page.goto("/");
  const result = await config;
  expect(result.status()).toBe(200);
  expect(result.headers()["cache-control"]).toContain("no-store");
  expect(await result.json()).toEqual({ mode: "closed", contact: null });
  await expect(page.locator("#availability")).toContainText("Orders closed");
  await page.getByRole("link", { name: "Track request", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Need a new link?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download PDF" })).toBeHidden();
  await expectFits(page);
});

test("each customer policy shows its own section and links to request tracking", async ({ page }) => {
  const policies = {
    privacy: "Privacy notice", terms: "Review terms",
    refund: "Cancellations and refunds", contact: "Contact Cart Check"
  };
  for (const [name, heading] of Object.entries(policies)) {
    const path = "/cart-check/" + name;
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(heading);
    await expect(page.locator('a[aria-current="page"]')).toHaveAttribute("href", path);
    await expect(page.locator("header a[href='/track']")).toBeVisible();
    await expectFits(page);
  }
  await expect(page.locator("#contact-note")).toContainText("unavailable");
  await expect(page.locator("#contact-link")).toBeHidden();
});

test("private links are cleared, sent only in POST bodies, and replaced on the same tab", async ({ page }) => {
  const first = "A".repeat(43);
  const second = "B".repeat(43);
  const calls: unknown[] = [];
  const urls: string[] = [];
  page.on("request", req => urls.push(req.url(), req.headers().referer || ""));
  await page.route(api + "/track", async route => {
    const req = route.request();
    const body = req.postDataJSON();
    calls.push({ method: req.method(), body });
    if (body.token === second) return route.fulfill({ status: 410, json: { error: "Expired link" } });
    return route.fulfill({ json: {
      verified: true, code: "CC-123456789ABC", status: "delivered", variant: "Blue shirt",
      price: "14.95", timeZone: "America/New_York", reportAvailable: true
    } });
  });
  await page.goto("/track#token=short");
  await expect(page.getByRole("heading", { name: "Link unavailable" })).toBeVisible();
  await expect(page).toHaveURL(/\/track$/);
  expect(calls).toHaveLength(0);
  await page.evaluate(token => { location.hash = "token=" + token; }, first);
  await expect(page.getByText("Blue shirt")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download PDF" })).toBeVisible();
  await expect(page).toHaveURL(/\/track$/);
  await page.evaluate(token => { location.hash = "token=" + token; }, second);
  await expect(page.getByText("Expired link")).toBeVisible();
  await expect(page).toHaveURL(/\/track$/);
  await expect(page.getByText("Blue shirt")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download PDF" })).toBeHidden();
  expect(calls).toEqual([first, second].map(token => ({ method: "POST", body: { action: "view", token } })));
  expect(urls.join(" ")).not.toContain(first);
  expect(urls.join(" ")).not.toContain(second);
});

test("unsigned requests cannot run maintenance or read the dashboard, and cross-origin writes fail", async ({ request }) => {
  for (const path of ["admin", "maintenance"]) {
    const result = await request.get(api + "/" + path);
    expect(result.status()).toBe(path === "admin" ? 503 : 401);
    expect(result.headers()["cache-control"]).toContain("no-store");
    expect(await result.json()).toEqual({ error: expect.any(String) });
  }
  for (const path of ["requests", "resend", "track", "admin", "admin/login", "admin/logout", "admin/report"]) {
    const result = await request.post(api + "/" + path, { headers: { Origin: "https://unrelated.example" }, data: {} });
    expect(result.status(), path).toBe(403);
  }
  const closed = await request.post(api + "/requests", {
    headers: { Origin: process.env.CART_SITE_ORIGIN || "https://howdoi.id.vn" }, data: {}
  });
  expect(closed.status()).toBe(503);
});

test("admin stays closed when unconfigured and asks for a six-digit code when ready", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByText(/Trang quản trị chưa sẵn sàng/)).toBeVisible();
  await expect(page.locator("input")).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expectFits(page);

  await page.route(api + "/admin", route => route.fulfill({ status: 401, json: { error: "Unauthorized" } }));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Đăng nhập quản trị" })).toBeVisible();
  await expect(page.getByLabel("Email quản trị")).toHaveAttribute("type", "email");
  await expect(page.getByLabel("Mật khẩu")).toHaveAttribute("type", "password");
  const code = page.getByLabel(/Mã xác thực/);
  await expect(code).toHaveAttribute("autocomplete", "one-time-code");
  await code.fill("12345");
  expect(await code.evaluate(el => el.matches(":invalid"))).toBe(true);
  await code.fill("123456");
  expect(await code.evaluate(el => el.matches(":valid"))).toBe(true);
  await expectFits(page);
});
