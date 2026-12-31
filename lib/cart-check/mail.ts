import { randomUUID } from "node:crypto";
import { contact, db, secretDigest, siteOrigin, type Db } from "./config";
import { sendMail } from "./providers";

const subjects = {
  verify: "Confirm your email", received: "Request received", owner: "New verified request",
  update: "Request update", report: "Your private report is ready", access: "Your new tracking link"
};
type Kind = keyof typeof subjects;

export async function enqueue(sql: Db, orderId: string, kind: Kind, summary: string) {
  // Do not retry a stale payment instruction after cancellation or payment.
  // Keep the record and its link in case the provider accepted the original.
  if (kind === "update" || kind === "report" || kind === "received") {
    await sql`update cart_check.emails set state='superseded' where order_id=${orderId}
      and kind in ('verify','received','update','report') and state in ('pending','sending','failed')`;
  }
  const id = randomUUID();
  const tokenHash = kind === "owner" ? null : secretDigest("token:"+secretDigest("link:"+id));
  await sql`insert into cart_check.emails(id,order_id,kind,summary,token_hash)
    values(${id},${orderId},${kind},${summary},${tokenHash})`;
}

// Claim in the database before contacting Resend. Retrying the same email uses
// the same payload, link and idempotency key inside the provider's 24h window.
export async function dispatch(orderId?:string) {
  const sql = db();
  const items = await sql`
    with candidates as (
      select id from cart_check.emails where
        ${orderId ? sql`order_id=${orderId} and` : sql``}
        created_at > now()-interval '23 hours' and (
          state='pending' or
          (state='sending' and attempted_at < now()-interval '5 minutes') or
          (state='failed' and attempts<3 and attempted_at < now()-interval '10 minutes')
        )
      order by created_at limit 6 for update skip locked
    ), claimed as (
      update cart_check.emails set state='sending',attempted_at=now(),attempts=attempts+1
      where id in (select id from candidates) returning *
    )
    select m.*,o.code,c.email from claimed m join cart_check.orders o on o.id=m.order_id
    join cart_check.requests r on r.id=o.id join cart_check.customers c on c.id=r.customer_id`;
  // Keep batches small to respect provider throttles. No request details in logs.
  for (const item of items) {
    const kind = item.kind as Kind;
    const admin = kind === "owner";
    const link = siteOrigin() + (admin ? "/admin" : "/track#token=" + secretDigest("link:"+item.id));
    const text = [
      "Cart Check  •  " + item.code, item.summary,
      admin ? "Open the dashboard" : (kind === "verify" ? "Confirm your email on this page" : "View your request"),
      link,
      ...(admin ? [] : [
        "This private link expires 7 days after issue. Keep it to yourself. Request a new one at " + siteOrigin() + "/track using this code and email address.",
        "If you didn’t request this email, you can ignore it. We never ask for Shopify passwords or card details."
      ])
    ].join("\n\n");
    const payload = {id:item.id,to:admin ? contact()! : item.email,subject:subjects[kind]+" · "+item.code,text};
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 700));
      const [live] = await sql`select id from cart_check.emails where id=${item.id} and state='sending'`;
      if (!live) break;
      try {
        await sendMail(payload);
      } catch {
        if (attempt === 0) continue;
        await sql`update cart_check.emails set state='failed' where id=${item.id} and state='sending'`;
        break;
      }
      await sql`update cart_check.emails set state='sent',sent_at=now() where id=${item.id}`;
      break;
    }
  }
}
