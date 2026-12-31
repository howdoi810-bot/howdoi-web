import { Temporal } from "@js-temporal/polyfill";
import { z } from "zod";
import type { AdminCommand } from "./contracts";

export function deadline(instant: Date, timeZone: string) {
  let time = Temporal.Instant.fromEpochMilliseconds(instant.getTime()).toZonedDateTimeISO(timeZone);
  for (let days = 0; days < 2;) {
    time = time.add({ days: 1 });
    if (time.dayOfWeek <= 5) days++;
  }
  return new Date(time.epochMilliseconds);
}

// Reject obvious local/private links. No DNS or HTTP lookup of a store.
function productLink(text: string) {
  if (!/^https:\/\/[a-z0-9.-]+\//i.test(text) || /[?#@%\\\s<>=\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(text)) return false;
  let url;
  try { url = new URL(text); } catch { return false; }
  const h = url.hostname;
  if (url.pathname === "/" || url.port || h.length > 253 || !/\.[a-z]{2,63}$/i.test(h)) return false;
  if (h.split(".").some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return false;
  if (/(^|\.)(localhost|local|lan|internal|intranet|home|corp|localdomain|test|invalid|onion|arpa|private|nip\.io|sslip\.io)$/i.test(h)) return false;
  return !/(?:^|[^a-z0-9])(?:api[-_]?key|token|secret|password|session|auth|admin|preview|login|account|checkout|invite|signature|private)(?=$|[^a-z0-9])|(?:shpat|shpca|shppa|shpss|sk_live)_|[a-z0-9]{32,}/i.test(text);
}

const safeText = (max:number,min=1) => z.string().trim().min(min).max(max).refine(value =>
  !/https?:\/\/|@|(?:\d[\s().+-]*){10}|\b(?:password|passcode|credentials?|secret|token|api[-_ ]?key|bearer)\b|(?:shpat|shpca|shppa|shpss|sk_live)_|[\u0000-\u0008\u000b-\u001f]/i.test(value)
);
const email = z.string().trim().max(254).toLowerCase().pipe(z.email());
export const intake = z.strictObject({
  requestId: z.uuid(), mode:z.enum(["interest","orders"]), name:safeText(100),
  email, url:z.string().trim().max(1500).refine(productLink), variant:safeText(100),
  price:z.string().regex(/^\d{1,9}(?:\.\d{1,2})?$/).refine(v=>Number(v)>0),
  concern:safeText(180,0), timeZone:z.string().max(80).refine(v=>{
    if (!(v === "UTC" || /^[a-zA-Z_+-]+\/[a-zA-Z_+\d/-]+$/.test(v))) return false;
    try { new Intl.DateTimeFormat("en-US",{timeZone:v}); return true; } catch { return false; }
  }),
  market:z.literal("us"), scope:z.literal("one"), permission:z.literal(true), consent:z.literal(true)
});
export const trackInput=z.strictObject({token:z.string().regex(/^[a-zA-Z0-9_-]{43}$/),action:z.enum(["verify","view","download"])});
export const resendInput=z.strictObject({email,code:z.string().trim().toUpperCase().regex(/^CC-[0-9A-F]{12}$/)});
export const loginInput=z.strictObject({ email,password:z.string().min(1).max(500),code:z.string().regex(/^\d{6}$/) });
const reference=z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,80}$/);
const ref={id:z.uuid(),version:z.int().positive()};
const message=z.string().trim().min(3).max(500);
export const uploadRef=z.strictObject({id:z.uuid(),version:z.coerce.number().int().positive()});
export const command:z.ZodType<AdminCommand> = z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("settings"),acceptInterest:z.boolean(),acceptOrders:z.boolean(),capacity:z.union([z.literal(1),z.literal(2)])}),
  z.strictObject({...ref,action:z.literal("approve"),permission:z.literal(true)}),
  z.strictObject({...ref,action:z.enum(["ask","decline"]),message}),
  z.strictObject({...ref,action:z.enum(["reserve","invoice"]),invoice:reference}),
  z.strictObject({...ref,action:z.literal("paid"),transaction:reference,amountCents:z.literal(11900),feeCents:z.int().min(0).max(11900),confirmed:z.literal(true)}),
  z.strictObject({...ref,action:z.literal("cancel"),confirmed:z.literal(true)}),
  z.strictObject({...ref,action:z.literal("refund"),refund:reference,confirmed:z.literal(true),reason:message}),
  z.strictObject({...ref,action:z.enum(["start","resend"])}),
  z.strictObject({...ref,action:z.literal("notes"),notes:z.string().trim().max(3000),minutes:z.int().min(0).max(60000)}),
  z.strictObject({...ref,action:z.enum(["preview","deliver"]),reportId:z.uuid()}),
  z.strictObject({...ref,action:z.literal("retry"),emailId:z.uuid()})
]);
