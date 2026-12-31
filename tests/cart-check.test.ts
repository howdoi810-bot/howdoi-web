import assert from "node:assert/strict";
import test from "node:test";
import { mode, readiness } from "../lib/cart-check/config";
import { command, deadline, intake, resendInput, trackInput } from "../lib/cart-check/validation";

const id = "4d5fa310-3767-498a-bc7f-91334ccaeac6";
const brief = {
  requestId: id, mode: "interest", name: "Demo Merchant", email: "Demo@Example.com",
  url: "https://shop.example.com/products/shirt", variant: "Blue / Small", price: "29.95",
  concern: "", timeZone: "America/New_York", market: "us", scope: "one", permission: true, consent: true
};

test("two weekdays preserve the buyer's local time through both US daylight saving transitions", () => {
  const due = (paid: string, zone = "America/New_York") => deadline(new Date(paid), zone).toISOString();
  assert.equal(due("2026-03-06T17:00Z"), "2026-03-10T16:00:00.000Z");
  assert.equal(due("2026-10-30T16:00Z"), "2026-11-03T17:00:00.000Z");
  assert.equal(due("2026-03-08T16:00Z"), "2026-03-10T16:00:00.000Z");
  // Thursday night in LA is already Friday in UTC. Delivery is Monday night in LA.
  assert.equal(due("2026-05-08T06:30Z", "America/Los_Angeles"), "2026-05-12T06:30:00.000Z");
});

test("intake requires a single authorized US review and rejects private or sensitive details", () => {
  assert.equal(intake.parse(brief).email, "demo@example.com");
  assert.equal(intake.parse({ ...brief, mode: "orders" }).mode, "orders");
  for (const changes of [
    { market: "au" }, { scope: "many" }, { permission: false }, { consent: false },
    { price: "0" }, { price: "2.999" }, { timeZone: "Invalid/Zone" }, { feeCents: 0 },
    { concern: "Call me at 212-555-0101" }, { variant: "password example" },
    { url: "http://shop.example.com/products/example" }, { url: "https://127.0.0.1/products/example" },
    { url: "https://customer@shop.example.com/products/example" }, { url: brief.url + "?preview=1" },
    { url: "https://shop.example.com/admin/products/example" }, { url: brief.url + "#secret" }
  ]) {
    assert.equal(intake.safeParse({ ...brief, ...changes }).success, false, JSON.stringify(changes));
  }
});

test("a request code is for link recovery only and cannot authorize a private download", () => {
  const code = resendInput.parse({ email: brief.email, code: " cc-012345abcdef " }).code;
  assert.equal(code, "CC-012345ABCDEF");
  assert.equal(trackInput.safeParse({ action: "download", token: code }).success, false);
  const token = "A".repeat(43);
  assert.equal(trackInput.safeParse({ action: "download", token }).success, true);
  assert.equal(trackInput.safeParse({ action: "download", token, reportId: id }).success, false);
});

test("reserving and confirming an invoice use the same normalized PayPal reference", () => {
  for (const action of ["reserve", "invoice"]) {
    const ref = { id, action, version: 1 };
    assert.deepEqual(command.parse({ ...ref, invoice: " inv-123 " }), { ...ref, invoice: "INV-123" });
    assert.equal(command.safeParse({ ...ref, invoice: "https://example.com" }).success, false);
    assert.equal(command.safeParse(ref).success, false);
  }
});

test("manual payment needs an explicit confirmation, a valid reference and exactly US$119", () => {
  const paid = { action: "paid", id, version: 1, transaction: "pay-123", amountCents: 11900, feeCents: 350, confirmed: true };
  assert.deepEqual(command.parse(paid), { ...paid, transaction: "PAY-123" });
  for (const changes of [
    { confirmed: false }, { version: 0 }, { transaction: "https://example.com" },
    { amountCents: 119 }, { feeCents: -1 }, { feeCents: 1.5 }, { feeCents: 12000 }
  ]) {
    assert.equal(command.safeParse({ ...paid, ...changes }).success, false, JSON.stringify(changes));
  }
  assert.equal(command.safeParse({ action: "settings", acceptInterest: true, acceptOrders: true, capacity: 3 }).success, false);
});

test("intake and payment gates require production readiness and explicit operator settings", t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = {
    ...original, VERCEL_ENV: "production", CART_SITE_ORIGIN: "https://example.com",
    CART_ADMIN_UID: id, CART_LINK_SECRET: "a".repeat(32), CART_DATABASE_URL: "postgres://localhost/fixture",
    SUPABASE_URL: "https://supabase.example.com", SUPABASE_ANON_KEY: "fixture", SUPABASE_SERVICE_ROLE_KEY: "fixture",
    CART_CONTACT_EMAIL: "contact@example.com", CART_MAIL_FROM: "mail@example.com", RESEND_API_KEY: "fixture",
    CRON_SECRET: "b".repeat(16), CART_INTAKE_VERIFIED: "false", CART_PAYPAL_VERIFIED: "false"
  };
  const enabled = { acceptInterest: true, acceptOrders: true, capacity: 2 } as const;
  assert.equal(mode(enabled), "closed");
  process.env.CART_INTAKE_VERIFIED = "true";
  assert.equal(mode(enabled), "interest");
  process.env.CART_PAYPAL_VERIFIED = "true";
  assert.equal(mode(enabled), "orders");
  assert.equal(mode({ ...enabled, acceptOrders: false }), "interest");
  assert.equal(mode({ ...enabled, acceptInterest: false }), "closed");
  for (const key of ["CART_CONTACT_EMAIL", "CART_LINK_SECRET", "CRON_SECRET", "RESEND_API_KEY", "CART_ADMIN_UID"]) {
    const previous = process.env[key];
    delete process.env[key];
    assert.equal(mode(enabled), "closed", key);
    process.env[key] = previous;
  }
  for (const origin of ["http://example.com", "https://example.com/track", "invalid"]) {
    process.env.CART_SITE_ORIGIN = origin;
    assert.equal(mode(enabled), "closed");
  }
  process.env.CART_SITE_ORIGIN = "https://example.com";
  process.env.VERCEL_ENV = "preview";
  assert.deepEqual(readiness(), { adminReady: false, intakeReady: false, paypalReady: false });
  assert.equal(mode(enabled), "closed");
});
