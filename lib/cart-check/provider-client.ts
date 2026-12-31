import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

// Provider clients belong to the Node server or the local enrollment CLI.
// Construct them per request so one login cannot replace another user's JWT.
export function required(name: string) {
  const value = process.env[name]?.trim();
  if (typeof window !== "undefined" || !value) throw new Error("Missing server configuration");
  return value;
}

export function adminUid() {
  const value = required("CART_ADMIN_UID");
  if (!z.uuid().safeParse(value).success) throw new Error("Invalid admin configuration");
  return value.toLowerCase();
}

export const timedFetch: typeof fetch = (url, init) => {
  const deadline = AbortSignal.timeout(8_000);
  return fetch(url, {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline
  });
};

export function supabaseClient(key: "SUPABASE_ANON_KEY" | "SUPABASE_SERVICE_ROLE_KEY") {
  const url = new URL(required("SUPABASE_URL"));
  const local = !process.env.VERCEL && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Invalid Supabase origin");
  }
  return createClient(url.origin, required(key), {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: timedFetch }
  });
}
