import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { loginAdmin, logoutAdmin, removeReport, sendMail, signReport, storeReport, verifyAdmin } from "../lib/cart-check/providers";

const uid = "0f5e8290-b86a-4114-814b-13de5ad5fc27";
const id = "9e875cc6-4253-402f-a22b-b8beec4fc490";
const email = "owner@example.test";
const factor = { id, factor_type: "totp", status: "verified" };
const owner = { id: uid, email, factors: [factor] };
const origin = "https://project.example.test";
const path = uid + "/" + id + ".pdf";
const now = () => Math.floor(Date.now() / 1000);
const token = (claims: Record<string, unknown> = {}) => {
  const payload = { sub: uid, role: "authenticated", aal: "aal2", exp: now() + 900, iat: now(), ...claims };
  return "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify(payload)).toString("base64url") + ".dummy";
};

function mockProvider(t: TestContext, respond: (request: Request) => Response) {
  const env = {
    SUPABASE_URL: origin,
    SUPABASE_ANON_KEY: "sb_publishable_test",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    CART_ADMIN_UID: uid,
    RESEND_API_KEY: "test-api-key",
    CART_MAIL_FROM: "sender@example.test",
    CART_CONTACT_EMAIL: email
  };
  const saved = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => {
    for (const k of Object.keys(env)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });
  const calls: Request[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | Request | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    calls.push(request);
    return respond(request);
  });
  return calls;
}

test("one-step admin sign-in requires a verified TOTP, checks the new JWT remotely and discards refresh credentials", async t => {
  const initial = token({ aal: "aal1" });
  const elevated = token({ exp: now() + 7200 });
  const session = { user: owner, refresh_token: "fixture", expires_in: 7200, token_type: "bearer" };
  const calls = mockProvider(t, req => {
    switch (new URL(req.url).pathname.replace("/auth/v1/", "")) {
      case "token": return Response.json({ ...session, access_token: initial });
      case "factors/" + id + "/challenge": return Response.json({ id: "challenge", type: "totp" });
      case "factors/" + id + "/verify": return Response.json({ ...session, access_token: elevated });
      case "user": return Response.json(owner);
      case "logout": return new Response(null, { status: 204 });
      default: return new Response(null, { status: 404 });
    }
  });
  const signedIn = await loginAdmin(email, "fixture", "123456");
  assert.deepEqual(Object.keys(signedIn).sort(), ["expiresIn", "token"]);
  assert.equal(signedIn.token, elevated);
  assert.ok(signedIn.expiresIn > 0 && signedIn.expiresIn <= 3600);
  await logoutAdmin(signedIn.token);
  assert.equal(calls.length, 5);
  assert.equal(calls[1].headers.get("authorization"), "Bearer " + initial);
  assert.deepEqual(await calls[2].json(), { challenge_id: "challenge", code: "123456" });
  assert.equal(calls[3].headers.get("authorization"), "Bearer " + elevated);
  assert.equal(calls[4].url, origin + "/auth/v1/logout?scope=local");
  assert.equal(calls[4].headers.get("authorization"), "Bearer " + elevated);
  assert.ok(calls.every(r => r.headers.get("apikey") === "sb_publishable_test"));
});

test("admin access fails closed for revoked, stale, password-only, wrong-owner and unenrolled sessions", async t => {
  let profile = owner;
  let revoked = false;
  const calls = mockProvider(t, () => revoked
    ? Response.json({ message: "Revoked" }, { status: 401 }) : Response.json(profile));
  assert.equal(await verifyAdmin("invalid"), false);
  assert.equal(calls.length, 0);
  assert.equal(await verifyAdmin(token()), true);
  for (const claims of [{ sub: id }, { aal: "aal1" }, { exp: now() - 1 }, { iat: now() - 3601 }]) {
    assert.equal(await verifyAdmin(token(claims)), false);
  }
  profile = { ...owner, id };
  assert.equal(await verifyAdmin(token()), false);
  profile = { ...owner, factors: [{ ...factor, status: "unverified" }] };
  assert.equal(await verifyAdmin(token()), false);
  profile = owner;
  revoked = true;
  assert.equal(await verifyAdmin(token()), false);
  assert.ok(calls.every(r => r.url === origin + "/auth/v1/user"));
});

test("invalid MFA code never yields an admin token, and sign-in does not enroll factors", async t => {
  const calls = mockProvider(t, req => {
    if (req.url.includes("/token?")) return Response.json({
      user: owner, refresh_token: "fixture", expires_in: 900, access_token: token({ aal: "aal1" })
    });
    if (req.url.endsWith("/challenge")) return Response.json({ id: "challenge", type: "totp" });
    if (req.url.includes("/logout?")) return new Response(null, { status: 204 });
    return Response.json({ message: "Incorrect code" }, { status: 400 });
  });
  await assert.rejects(loginAdmin(email, "fixture", "123456"), /Admin sign-in failed/);
  assert.ok(calls.some(req => req.url.endsWith("/verify")));
  assert.ok(calls.every(req => !req.url.endsWith("/factors")));
  assert.ok(calls.at(-1)?.url.endsWith("logout?scope=local"));
});

test("private report operations limit content and names, avoid overwrite, sign for 15 minutes and allow removal", async t => {
  const calls = mockProvider(t, req => {
    if (req.url.includes("/sign/")) return Response.json({ signedURL: "/object/sign/cart-reports/" + path + "?token=fixture" });
    if (req.method === "DELETE") return Response.json([]);
    return Response.json({ Id: id, Key: path });
  });
  const pdf = Buffer.from("%PDF-1.7\nTest\n%%EOF");
  for (const bytes of [Buffer.from("invalid"), Buffer.from("%PDF-"), Buffer.alloc(4194305)]) {
    await assert.rejects(storeReport(path, bytes));
  }
  await assert.rejects(signReport("../" + path));
  await assert.rejects(removeReport(uid + "/unsafe.pdf"));
  assert.equal(calls.length, 0);
  await storeReport(path, pdf);
  assert.equal(calls[0].headers.get("content-type"), "application/pdf");
  assert.equal(calls[0].headers.get("x-upsert"), "false");
  assert.equal(calls[0].url, origin + "/storage/v1/object/cart-reports/" + path);
  assert.deepEqual(Buffer.from(await calls[0].arrayBuffer()), pdf);
  assert.equal(await signReport(path), origin + "/storage/v1/object/sign/cart-reports/" + path + "?token=fixture");
  assert.deepEqual(await calls[1].json(), { expiresIn: 900 });
  await removeReport(path);
  assert.deepEqual(await calls[2].json(), { prefixes: [path] });
  assert.ok(calls.every(req => req.headers.get("apikey") === "sb_secret_test"));
});

test("transactional emails use an outbox UUID on every attempt and refuse unsafe or unconfirmed requests", async t => {
  const calls = mockProvider(t, () => calls.length === 1
    ? Response.json({ message: "private provider error" }, { status: 422 }) : Response.json({ id: "receipt" }));
  const message = { to: email, id, subject: "Cart Check", text: "Sample status" };
  await assert.rejects(sendMail({ ...message, to: email + ",second@example.test" }));
  await assert.rejects(sendMail({ ...message, subject: "Subject\r\nBcc: bad@example.test" }));
  assert.equal(calls.length, 0);
  await assert.rejects(sendMail(message), /did not confirm acceptance/);
  await sendMail(message);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(req => req.headers.get("idempotency-key") === id && req.redirect === "error"));
  assert.equal(calls[1].url, "https://api.resend.com/emails");
  assert.deepEqual(await calls[1].json(), {
    from: "Cart Check <sender@example.test>", reply_to: email, to: [email], subject: message.subject, text: message.text
  });
});
