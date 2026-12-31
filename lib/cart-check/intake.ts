import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db, ensure, mode, secretDigest, settings, throttle } from "./config";
import { enqueue } from "./mail";
import { signReport } from "./providers";
import type { intake, trackInput, resendInput } from "./validation";

export async function register(data:z.infer<typeof intake>) {
  await throttle("intake:"+data.email,5,3600);
  return db().begin(async sql=>{
    const current = mode(await settings(sql,true));
    ensure(current === data.mode, "Availability changed. Refresh the page before continuing.");
    const [customer] = await sql`
      insert into cart_check.customers(email) values (${data.email})
      on conflict(email) do update set email=excluded.email returning id`;
    const duplicate = await sql`
      select r.id from cart_check.requests r join cart_check.orders o using(id)
      where r.customer_id=${customer.id} and r.url=${data.url} and lower(r.variant)=lower(${data.variant})
        and o.status not in ('completed','declined','cancelled','refunded')
        limit 1`;
    if (duplicate.length) {
      // An existing customer may have lost their confirmation email.
      const [recent] = await sql`select id from cart_check.emails where order_id=${duplicate[0].id}
        and created_at>now()-interval '10 minutes' limit 1`;
      if (!recent) await enqueue(sql,duplicate[0].id,"access","You already have a request for this product. Use the same request to continue.");
      return duplicate[0].id as string;
    }
    const [request] = await sql`
      insert into cart_check.requests(submission_id,customer_id,name,url,variant,price,concern,time_zone,mode,terms_version)
      values (${data.requestId},${customer.id},${data.name},${data.url},${data.variant},${data.price},${data.concern},
        ${data.timeZone},${data.mode},'cart-check-v1')
      on conflict(submission_id) do nothing returning id`;
    if (!request) {
      await sql`delete from cart_check.customers c where c.id=${customer.id} and not exists
        (select 1 from cart_check.requests where customer_id=c.id)`;
      return null;
    }
    const code = "CC-" + randomBytes(6).toString("hex").toUpperCase();
    await sql`insert into cart_check.orders(id,code,status)
      values (${request.id},${code},${current === "interest" ? "interested" : "pending_review"})`;
    await sql`insert into cart_check.events(order_id,action,actor) values(${request.id},'submitted','customer')`;
    await enqueue(sql, request.id, "verify",
      "Confirm your email for the US$119 mobile review. This does not book a review, authorize a charge or start a store test.");
    return request.id as string;
  });
}

export async function resendAccess(data:z.infer<typeof resendInput>) {
  await throttle("access:"+data.email,4,3600);
  return db().begin(async sql=>{
    const [row] = await sql`select o.id from cart_check.orders o join cart_check.requests r using(id)
      join cart_check.customers c on c.id=r.customer_id
      where c.email=${data.email} and o.code=${data.code} for update of o`;
    if (!row) return null;
    const [recent] = await sql`select id from cart_check.emails where order_id=${row.id}
      and kind='access' and created_at>now()-interval '1 minute'`;
    if (!recent) await enqueue(sql,row.id,"access","Use this link to access your request.");
    return row.id as string;
  });
}

export async function track(data:z.infer<typeof trackInput>) {
  const result = await db().begin(async sql=>{
    const [row] = await sql`
      select o.id, o.code,o.status,o.customer_message,r.variant,r.price::text,r.time_zone,r.verified_at,
        o.due_at,o.delivered_at,(
          select path from cart_check.reports where order_id=o.id and delivered_at is not null and deleted_at is null
            and o.delivered_at > now()-interval '30 days' order by version desc limit 1
        ) as path
      from cart_check.emails m join cart_check.orders o on o.id=m.order_id
      join cart_check.requests r on r.id=o.id
      where m.token_hash=${secretDigest("token:"+data.token)} and m.created_at > now()-interval '7 days'
      for update of o,r`;
    ensure(row,"This link has expired or is invalid. Request a new link.",410);
    let notify: string | null = null;
    if (!row.verified_at) {
      if (data.action !== "verify") return {body:{verified:false},notify};
      await sql`update cart_check.requests set verified_at=now() where id=${row.id}`;
      await sql`insert into cart_check.events(order_id,action,actor) values(${row.id},'verified','customer')`;
      await enqueue(sql,row.id,"received",row.status === "interested"
        ? "Your interest has been registered. No booking or payment has been made."
        : "We received your request. We’ll review the scope before any invoice is issued.");
      await enqueue(sql,row.id,"owner","A new request is ready for review.");
      notify = row.id;
    }
    const path = row.status === "delivered" || row.status === "completed" ? row.path : null;
    if (data.action === "download") {
      ensure(path,"There is no downloadable report for this request.",404);
      return {path:path as string,notify};
    }
    return {notify, body:{
      verified:true, code:row.code, status:row.status, variant:row.variant, price:row.price, timeZone:row.time_zone,
      dueAt:row.due_at, deliveredAt:row.delivered_at, reportAvailable:Boolean(path), customerMessage:row.customer_message
    }};
  });
  if (result.path) return {notify:null, body:{url:await signReport(result.path)}};
  return {notify:result.notify,body:result.body};
}
