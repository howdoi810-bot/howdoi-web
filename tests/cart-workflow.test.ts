import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { db } from "../lib/cart-check/config";
import { register, track } from "../lib/cart-check/intake";
import { dispatch } from "../lib/cart-check/mail";
import { maintain } from "../lib/cart-check/maintenance";
import { dashboard, operate, upload } from "../lib/cart-check/orders";
import { command, intake } from "../lib/cart-check/validation";

// Use a fresh, disposable database for each run. The test applies the real
// migration and leaves its data available for inspection in that database.
const database = process.env.CART_TEST_DATABASE_URL;
test("Cart Check workflow with PostgreSQL and simulated mail and storage", {
  skip: !database && "Set CART_TEST_DATABASE_URL to an empty local cart_test_* database",
}, async t => {
  const url = new URL(database!);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol) &&
    url.hostname === "127.0.0.1" && /^\/cart_test_[a-z0-9_]+$/.test(url.pathname) &&
    !url.search && !url.hash, "Use a local, disposable cart_test_* database");

  const saved = process.env;
  process.env = {
    NODE_ENV: "test",
    CART_DATABASE_URL: url.href, CART_ADMIN_UID: randomUUID(), CART_LINK_SECRET: randomUUID(),
    CART_SITE_ORIGIN: "https://cart.example.test", CART_MAIL_FROM: "cart@example.test",
    CART_CONTACT_EMAIL: "owner@example.test", CART_INTAKE_VERIFIED: "true", CART_PAYPAL_VERIFIED: "true",
    SUPABASE_URL: "https://storage.example.test", SUPABASE_ANON_KEY: "fixture",
    SUPABASE_SERVICE_ROLE_KEY: "fixture", RESEND_API_KEY: "fixture", CRON_SECRET: randomUUID()
  };
  t.after(() => { process.env = saved; });

  const tokens = new Map<string, string>();
  const attempts: { id: string | null; body: string }[] = [];
  const removed: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const endpoint = new URL(req.url);
    if (endpoint.origin === "https://api.resend.com") {
      const body = await req.text();
      attempts.push({ id: req.headers.get("idempotency-key"), body });
      if (attempts.length === 1) return Response.json({}, { status: 429 });
      const { to, text } = JSON.parse(body);
      const token = text.match(/\/track#token=([\w-]+)/)?.[1];
      if (token && !tokens.has(to[0])) tokens.set(to[0], token);
      return Response.json({ id: randomUUID() });
    }
    if (endpoint.origin !== process.env.SUPABASE_URL) throw new Error("Unexpected provider");
    if (req.method === "DELETE") {
      removed.push(...(await req.json()).prefixes);
      return Response.json([]);
    }
    if (endpoint.pathname.includes("/sign/")) {
      return Response.json({ signedURL: endpoint.pathname.slice("/storage/v1".length) + "?token=fixture" });
    }
    return Response.json({ Id: randomUUID(), Key: endpoint.pathname });
  });

  const sql = db();
  t.after(() => sql.end());
  const [check] = await sql`select current_database() as name, exists(
    select 1 from pg_namespace where nspname not in ('public','information_schema') and nspname !~ '^pg_'
    union all select 1 from pg_class where relnamespace='public'::regnamespace
  ) as populated`;
  assert.equal(check.name, url.pathname.slice(1));
  assert.equal(check.populated, false, "A fresh database is required for every run");
  const connection = await sql.reserve();
  try {
    await connection.file("supabase/migrations/202612300001_cart_check.sql");
  } finally {
    connection.release();
  }

  const conflict = { status: 409 };
  const form = (name: string) => intake.parse({
    requestId: randomUUID(), mode: "orders", name, email: name + "@example.test",
    url: "https://shop.example.com/products/cap", variant: "Blue", price: "22.99",
    concern: "", market: "us", timeZone: "America/New_York", scope: "one", permission: true, consent: true
  });
  const open = { action: "settings", acceptInterest: true, acceptOrders: true, capacity: 2 } as const;
  await assert.rejects(register(form("early")), conflict);
  await operate(open);
  const requests = [form("first"), form("second"), form("third")];
  const ids = await Promise.all(requests.map(async data => {
    const id = await register(data);
    assert.ok(id);
    return id;
  }));
  await sql`update cart_check.requests set created_at=now()-interval '2 days' where id=${ids[0]}`;
  assert.equal(await register(form("first")), ids[0]);
  assert.equal((await dashboard()).orders.length, 0);

  async function order(id: string) {
    const found = (await dashboard()).orders.find(o => o.id === id);
    assert.ok(found);
    return found;
  }
  async function act(id: string, fields: Record<string, unknown>) {
    return operate(command.parse({ id, version: (await order(id)).version, ...fields }));
  }
  const links = new Map<string, string>();
  for (const [i, id] of ids.entries()) {
    await dispatch(id);
    const token = tokens.get(requests[i].email);
    assert.ok(token);
    links.set(id, token);
    assert.deepEqual((await track({ token, action: "view" })).body, { verified: false });
    const verified = await Promise.all([1, 2].map(() => track({ token, action: "verify" })));
    assert.equal(verified.filter(result => result.notify === id).length, 1);
    assert.equal((await order(id)).emails.length, 3);
    await act(id, { action: "approve", permission: true });
  }

  assert.equal(attempts.length, 4);
  assert.ok(attempts[0].id);
  assert.deepEqual(attempts[0], attempts[1], "Quick retry reused its request key and link");

  const reserve = (id: string) => act(id, { action: "reserve", invoice: id });
  const invoice = (id: string) => act(id, { action: "invoice", invoice: id });
  await assert.rejects(invoice(ids[0]), conflict);
  const results = await Promise.allSettled(ids.map(reserve));
  const winners = ids.filter((_, i) => results[i].status === "fulfilled");
  assert.equal(winners.length, 2);
  const [paid, cancelled] = winners;
  const waiting = ids.find(id => !winners.includes(id))!;
  const failed = results[ids.indexOf(waiting)];
  assert.ok(failed.status === "rejected" && failed.reason.status === 409);
  await assert.rejects(operate({ ...open, capacity: 1 }), conflict);
  await assert.rejects(act(paid, { action: "invoice", invoice: "WRONG-ID" }), conflict);
  assert.equal((await order(paid)).invoiceAt, null);
  assert.equal((await order(paid)).emails.length, 4);
  await invoice(paid);
  await invoice(cancelled);
  await assert.rejects(act(paid, { action: "start" }), conflict);
  await act(cancelled, { action: "cancel", confirmed: true });
  const before = attempts.length;
  await dispatch(cancelled);
  const updates = attempts.slice(before).map(a => JSON.parse(a.body).text).join(" ");
  assert.match(updates, /request has been cancelled/);
  assert.doesNotMatch(updates, /Check your email for PayPal invoice/);
  await reserve(waiting);

  const payment = { action: "paid", transaction: "PAY-123", amountCents: 11900, feeCents: 499, confirmed: true };
  await act(paid, payment);
  const receipt = await order(paid);
  assert.equal(receipt.feeCents, 499);
  assert.ok(receipt.dueAt);
  await act(paid, { action: "start" });
  await assert.rejects(operate({
    action: "notes", id: paid, version: receipt.version, notes: "Stale form", minutes: 30
  }), conflict);
  const download = (id: string) => track({ token: links.get(id)!, action: "download" });
  const sendReport = async () => {
    await upload({ id: paid, version: (await order(paid)).version }, Buffer.from("%PDF-1.7\nFixture\n%%EOF"));
    const reportId = (await order(paid)).reports[0].id;
    await act(paid, { action: "deliver", reportId });
    const { body } = await download(paid);
    assert.ok(body && "url" in body && body.url.includes(paid + "/" + reportId + ".pdf"));
  };
  await assert.rejects(download(paid), { status: 404 });
  await sendReport();
  await assert.rejects(download(cancelled), { status: 404 });
  await sendReport();
  await assert.rejects(sendReport(), conflict);
  assert.equal(removed.length, 1, "Rejected upload removed from storage");

  await register(form("unverified"));
  await sql`update cart_check.requests set created_at=now()-interval '91 days'`;
  await sql`update cart_check.orders set delivered_at=now()-interval '31 days' where id=${paid}`;
  await sql`update cart_check.emails set created_at=now()-interval '8 days'`;
  await assert.rejects(download(paid), { status: 410 });
  assert.deepEqual(await maintain(), { completed: 1, deleted: 2, removed: 2 });
  assert.equal((await order(paid)).status, "completed");
  assert.equal((await order(waiting)).invoice, waiting.toUpperCase());
  assert.equal(removed.length, 3);
  assert.deepEqual(await maintain(), { completed: 0, deleted: 0, removed: 0 });
});
