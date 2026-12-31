import { db } from "./config";
import { dispatch } from "./mail";
import { removeReport } from "./providers";

// Scheduled maintenance never cancels an outstanding PayPal invoice. Only
// the operator can confirm that no payment is due and release the slot.
export async function maintain() {
  const sql = db();
  const completed = await sql`
    with finished as (
      update cart_check.orders set status='completed',version=version+1,customer_message=null
      where status='delivered' and delivered_at<=now()-interval '7 days' returning id
    ) insert into cart_check.events(order_id,action,actor) select id,'complete','system' from finished`;
  const stale = await sql`
    select r.id,r.path from cart_check.reports r join cart_check.orders o on o.id=r.order_id
    where r.deleted_at is null and coalesce(o.delivered_at,r.created_at)<=now()-interval '30 days' limit 50`;
  let deleted = 0;
  for (const file of stale) {
    await removeReport(file.path);
    await sql`update cart_check.reports set deleted_at=now() where id=${file.id}`;
    deleted++;
  }
  const removed = await sql.begin(async tx=>{
    // Lock before pruning, so the customer/order cannot convert during cleanup.
    const ids = await tx`select o.id from cart_check.requests r join cart_check.orders o using(id)
      where o.status in ('interested','pending_review','needs_information','declined','cancelled')
        and (o.status <> 'pending_review' or o.invoice is null)
        and r.created_at <= now()-interval '90 days' for update of o`;
    if (!ids.length) return 0;
    await tx`delete from cart_check.requests where id in ${tx(ids.map(item=>item.id))}`;
    await tx`delete from cart_check.customers c where not exists (select 1 from cart_check.requests where customer_id=c.id)`;
    return ids.length;
  });
  await sql`delete from cart_check.rate_limits where expires_at<now()`;
  await sql`update cart_check.emails set state='failed' where state in ('pending','sending') and created_at<now()-interval '23 hours'`;
  await dispatch();
  return {completed:completed.count, deleted, removed};
}
