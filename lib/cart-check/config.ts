import { createHmac } from "node:crypto";
import postgres from "postgres";
import { z } from "zod";
import type { Settings } from "./contracts";

export class Problem extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function ensure(value: unknown, message: string, status = 409): asserts value {
  if (!value) throw new Problem(status, message);
}

export function local(url: URL) {
  return !process.env.VERCEL && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

function validOrigin(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
  if (url.protocol === "https:" || (local(url) && url.protocol === "http:")) return url.origin;
  return null;
}

export function siteOrigin() {
  const origin = validOrigin(process.env.CART_SITE_ORIGIN || "https://howdoi.id.vn");
  ensure(origin, "Invalid site origin.", 503);
  return origin;
}

export function contact() {
  const address = process.env.CART_CONTACT_EMAIL;
  return address && z.email().safeParse(address).success ? address : null;
}

export function readiness() {
  const env = process.env;
  const isolated = !env.VERCEL_ENV || env.VERCEL_ENV === "production";
  const adminReady = isolated && Boolean(env.CART_DATABASE_URL && env.SUPABASE_URL && env.SUPABASE_ANON_KEY
    && env.SUPABASE_SERVICE_ROLE_KEY && z.uuid().safeParse(env.CART_ADMIN_UID).success
    && env.CART_LINK_SECRET && env.CART_LINK_SECRET.length >= 32);
  const intakeReady = adminReady && Boolean(validOrigin(env.CART_SITE_ORIGIN || "") && contact() && env.RESEND_API_KEY
    && z.email().safeParse(env.CART_MAIL_FROM).success && env.CRON_SECRET && env.CRON_SECRET.length >= 16
    && env.CART_INTAKE_VERIFIED === "true");
  return { adminReady, intakeReady, paypalReady: intakeReady && env.CART_PAYPAL_VERIFIED === "true" };
}

export function mode(settings:Settings) {
  const { intakeReady, paypalReady } = readiness();
  if (!intakeReady || !settings.acceptInterest) return "closed";
  return paypalReady && settings.acceptOrders ? "orders" : "interest";
}

let pool: postgres.Sql | undefined;
export type Db = postgres.Sql | postgres.TransactionSql;

export function db() {
  if (pool) return pool;
  const connection = process.env.CART_DATABASE_URL;
  ensure(connection, "Database is not configured.", 503);
  const url = new URL(connection);
  // Use the Supabase transaction pooler. Keep credentials and SQL off the client.
  ensure(!url.searchParams.has("sslmode"), "Use a connection string without sslmode.", 503);
  pool = postgres(connection, {
    max: 3, prepare: false, connect_timeout: 6, idle_timeout: 15,
    ssl: local(url) ? false : { rejectUnauthorized: true },
    onnotice: () => {},
  });
  return pool;
}

export function secretDigest(text: string) {
  const secret = process.env.CART_LINK_SECRET;
  ensure(secret && secret.length >= 32, "Access is not configured.", 503);
  return createHmac("sha256", secret).update(text).digest("base64url");
}

export async function settings(sql: Db, lock = false): Promise<Settings> {
  const [row] = await sql<Settings[]>`
    select accept_interest as "acceptInterest", accept_orders as "acceptOrders", capacity
    from cart_check.settings where singleton ${lock ? sql`for update` : sql``}`;
  ensure(row, "Settings are unavailable.", 503);
  return row;
}

export async function throttle(key: string, limit: number, seconds: number) {
  const sql = db();
  const [row] = await sql`
    insert into cart_check.rate_limits as r(key,expires_at)
    values (${secretDigest("rate:"+key)},now() + ${seconds} * interval '1 second')
    on conflict(key) do update set
      hits = case when r.expires_at <= now() then 1 else r.hits+1 end,
      expires_at = case when r.expires_at <= now() then excluded.expires_at else r.expires_at end
    returning hits`;
  ensure(row.hits <= limit, "Too many attempts. Please try again later.", 429);
}
