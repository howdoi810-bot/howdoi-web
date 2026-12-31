import { Buffer } from "node:buffer";
import { z } from "zod";
import { adminUid, required, supabaseClient, timedFetch } from "./provider-client";

const denied = () => new Error("Admin sign-in failed");
const accessToken = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

async function validFor(token: string): Promise<number> {
  if (token.length > 4096 || !accessToken.test(token)) return 0;
  const uid = adminUid();
  // Auth validates this exact JWT and live user/session before its claims
  // are used. A password-only session can also have an enrolled factor.
  const { data: { user }, error } = await supabaseClient("SUPABASE_ANON_KEY").auth.getUser(token);
  if (error || !user || user.id !== uid ||
      !user.factors?.some(f => f.factor_type === "totp" && f.status === "verified")) return 0;
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  if (claims.sub !== uid || claims.aal !== "aal2" || claims.role !== "authenticated" ||
      !Number.isSafeInteger(claims.exp) || !Number.isSafeInteger(claims.iat)) return 0;
  const now = Math.floor(Date.now() / 1000);
  return Math.max(0, Math.min(claims.exp, claims.iat + 3600, now + 3600) - now);
}

export async function verifyAdmin(token: string): Promise<boolean> {
  try {
    return await validFor(token) > 0;
  } catch {
    return false;
  }
}

export async function loginAdmin(email: string, password: string, code: string) {
  if (!/^\d{6}$/.test(code) || !z.email().safeParse(email).success || !password) throw denied();
  const uid = adminUid();
  const { auth } = supabaseClient("SUPABASE_ANON_KEY");
  const { data: { user }, error } = await auth.signInWithPassword({ email, password });
  if (error || !user) throw denied();
  try {
    const factor = user.factors?.find(f => f.factor_type === "totp" && f.status === "verified");
    if (user.id !== uid || !factor) throw denied();
    const result = await auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (result.error) throw denied();
    const token = result.data.access_token;
    const expiresIn = await validFor(token);
    if (!expiresIn) throw denied();
    // The refresh token is discarded with this request's in-memory client.
    return { token, expiresIn };
  } catch {
    await auth.signOut({ scope: "local" }).catch(() => {});
    throw denied();
  }
}

export async function logoutAdmin(token: string): Promise<void> {
  if (token.length > 4096 || !accessToken.test(token)) return;
  const { error } = await supabaseClient("SUPABASE_ANON_KEY").auth.admin.signOut(token, "local");
  if (error && error.status !== 401 && error.status !== 403) throw new Error("Sign-out unavailable");
}

function reports(path: string) {
  // Object keys are server-generated order/report UUID pairs, never a
  // customer-supplied URL, storage bucket, or local upload filename.
  const parts = path.split("/");
  if (parts.length !== 2 || !path.endsWith(".pdf") ||
      !z.uuid().safeParse(parts[0]).success || !z.uuid().safeParse(parts[1].slice(0, -4)).success) {
    throw new Error("Invalid report key");
  }
  return supabaseClient("SUPABASE_SERVICE_ROLE_KEY").storage.from("cart-reports");
}

export async function storeReport(path: string, bytes: Uint8Array): Promise<void> {
  if (bytes.length > 4 * 1024 * 1024 || Buffer.from(bytes.subarray(0, 5)).toString() !== "%PDF-" ||
      !Buffer.from(bytes.subarray(-1024)).includes("%%EOF")) throw new Error("Invalid PDF");
  const { error } = await reports(path).upload(path, bytes, {
    contentType: "application/pdf", upsert: false, cacheControl: "0"
  });
  if (error) throw new Error("Report upload failed");
}

export async function signReport(path: string): Promise<string> {
  const { data, error } = await reports(path).createSignedUrl(path, 900);
  if (error || !data?.signedUrl) throw new Error("Report unavailable");
  return data.signedUrl;
}

export async function removeReport(path: string): Promise<void> {
  const { error } = await reports(path).remove([path]);
  if (error) throw new Error("Report deletion failed");
}

type Mail = { to: string; subject: string; text: string; id: string };

export async function sendMail({ to, subject, text, id }: Mail): Promise<void> {
  const sender = required("CART_MAIL_FROM");
  const replyTo = required("CART_CONTACT_EMAIL");
  if (![sender, replyTo, to].every(email => z.email().safeParse(email).success) ||
      !subject.trim() || /[\r\n]/.test(subject) || !text.trim() || !z.uuid().safeParse(id).success) {
    throw new Error("Invalid email fields");
  }
  const result = await timedFetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + required("RESEND_API_KEY"),
      "Content-Type": "application/json",
      "Idempotency-Key": id
    },
    body: JSON.stringify({ from: "Cart Check <" + sender + ">", reply_to: replyTo, to: [to], subject, text })
  });
  if (!result.ok || !(await result.json()).id) throw new Error("Email provider did not confirm acceptance");
}
