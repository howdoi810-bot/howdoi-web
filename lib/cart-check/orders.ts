import { randomUUID } from "node:crypto";
import type { AdminCommand, Dashboard, Order, OrderRef, Status } from "./contracts";
import { db, ensure, mode, readiness, settings, type Db } from "./config";
import { enqueue } from "./mail";
import { deadline } from "./validation";
import { signReport, storeReport, removeReport } from "./providers";

const active = ["awaiting_payment","paid","in_progress"];
const reviewing = ["interested","pending_review","needs_information"];

export async function dashboard(): Promise<Dashboard> {
  const sql = db();
  const { intakeReady, paypalReady } = readiness();
  const orders = await sql<Order[]>`
    select o.id,o.code,o.version,o.status,r.name,c.email,r.url,r.variant,r.price::text,r.concern,r.time_zone as "timeZone",
      r.created_at as "createdAt",r.verified_at as "verifiedAt",o.approved_at as "approvedAt",
      o.invoice,o.invoice_at as "invoiceAt",p.reference as transaction,p.created_at as "paidAt",
      coalesce(p.fee_cents,0) as "feeCents",f.reference as refund,f.created_at as "refundedAt",
      o.due_at as "dueAt",o.delivered_at as "deliveredAt",o.notes,o.minutes,o.customer_message as "customerMessage",
      coalesce((select json_agg(json_build_object('id',id,'version',version,'createdAt',created_at,
        'deliveredAt',delivered_at,'expired',deleted_at is not null or coalesce(o.delivered_at,created_at) <= now()-interval '30 days')
        order by version desc) from cart_check.reports where order_id=o.id),'[]') as reports,
      coalesce((select json_agg(json_build_object('action',action,'createdAt',created_at)
        order by id desc) from cart_check.events where order_id=o.id),'[]') as events,
      coalesce((select json_agg(json_build_object('id',id,'kind',kind,'state',state,'createdAt',created_at)
        order by created_at desc) from cart_check.emails where order_id=o.id),'[]') as emails
    from cart_check.orders o join cart_check.requests r using(id) join cart_check.customers c on r.customer_id=c.id
    left join cart_check.transactions p on p.order_id=o.id and p.kind='payment'
    left join cart_check.transactions f on f.order_id=o.id and f.kind='refund'
    where r.verified_at is not null order by r.verified_at desc`;
  return { settings:await settings(sql), intakeReady, paypalReady, orders };
}

async function slots(sql: Db) {
  const [row] = await sql`select count(*)::integer as used from cart_check.orders where status in ${sql(active)}
    or (status='pending_review' and invoice is not null)`;
  return row.used as number;
}

async function locked(sql: Db, ref: OrderRef) {
  const [order] = await sql`
    select o.*, r.time_zone, now() as at from cart_check.orders o join cart_check.requests r using(id)
    where o.id=${ref.id} and r.verified_at is not null for update of o`;
  ensure(order, "Không tìm thấy yêu cầu.",404);
  ensure(order.version === ref.version, "Đơn đã thay đổi. Hãy tải lại trước khi thao tác.");
  return order;
}

async function record(sql:Db, id:string | null, action:string) {
  if (id) await sql`update cart_check.orders set version=version+1 where id=${id}`;
  await sql`insert into cart_check.events(order_id,action,actor) values(${id},${action},${process.env.CART_ADMIN_UID!})`;
}

function canDeliver(status:string, delivered:Date | null, now: Date) {
  ensure(status === "in_progress" || (status === "delivered" && delivered &&
    now.getTime() < delivered.getTime() + 7*86400000), "Đơn chưa sẵn sàng hoặc đã hết hạn chỉnh sửa.");
}

export async function operate(cmd: AdminCommand) {
  // Serialize approval and invoicing on the single settings row. The capacity
  // check and transition share one transaction even across serverless instances.
  const preview = await db().begin(async sql=>{
    const current = await settings(sql,true);
    if (cmd.action === "settings") {
      const ready = readiness();
      ensure(!cmd.acceptInterest || ready.intakeReady, "Chưa xác minh cấu hình nhận yêu cầu.");
      ensure(!cmd.acceptOrders || (cmd.acceptInterest && ready.paypalReady), "Chưa xác minh PayPal hoặc chưa mở biểu mẫu.");
      ensure(cmd.capacity >= await slots(sql), "Còn quá nhiều đơn đang xử lý để giảm giới hạn.");
      await sql`update cart_check.settings set accept_interest=${cmd.acceptInterest},
        accept_orders=${cmd.acceptOrders}, capacity=${cmd.capacity} where singleton`;
      await record(sql,null,"settings");
      return;
    }
    const order = await locked(sql,cmd);
    const {id,status,at} = order;
    const mayReview = reviewing.includes(status);
    let change: Status | undefined;
    let message:string | null = null;
    switch(cmd.action) {
      case "approve":
        ensure(mayReview && !order.approved_at && mode(current)==="orders", "Chưa thể duyệt đơn này.");
        ensure(await slots(sql) < current.capacity, "Đã đủ số đơn đang xử lý.");
        await sql`update cart_check.orders set approved_at=now() where id=${id}`;
        change="pending_review";
        message="Your scope has been approved. Wait for an invoice before paying.";
        break;
      case "ask":
      case "decline":
        ensure(mayReview && !order.invoice, "Không thể thay đổi yêu cầu sau khi giữ chỗ.");
        await sql`update cart_check.orders set approved_at=null where id=${id}`;
        change=cmd.action==="ask" ? "needs_information" : "declined";
        message=cmd.message;
        break;
      case "reserve":
        ensure(mode(current)==="orders" && status==="pending_review" && order.approved_at && !order.invoice,
          "Cần duyệt phạm vi và bật nhận đơn trước khi giữ chỗ.");
        ensure(await slots(sql) < current.capacity, "Đã đủ số đơn đang xử lý.");
        await sql`update cart_check.orders set invoice=${cmd.invoice} where id=${id}`;
        break;
      case "invoice":
        ensure(mode(current)==="orders" && status==="pending_review" && order.approved_at && order.invoice===cmd.invoice,
          "Cần giữ chỗ đúng mã hóa đơn và bật nhận đơn.");
        await sql`update cart_check.orders set invoice_at=now() where id=${id}`;
        change="awaiting_payment";
        message="Check your email for PayPal invoice "+cmd.invoice+" for US$119. Contact us before paying if more than 48 hours have passed.";
        break;
      case "paid": {
        ensure(status==="awaiting_payment" && readiness().paypalReady, "Cần hóa đơn đang chờ và PayPal đã xác minh.");
        const due = deadline(at,order.time_zone);
        await sql`insert into cart_check.transactions(order_id,kind,reference,amount_cents,fee_cents)
          values(${id},'payment',${cmd.transaction},11900,${cmd.feeCents})`;
        await sql`update cart_check.orders set due_at=${due} where id=${id}`;
        change="paid";
        message="Payment confirmed. Your report is due by "+due.toLocaleString("en-US",{timeZone:order.time_zone,dateStyle:"medium",timeStyle:"short"})+" ("+order.time_zone+").";
        break;
      }
      case "start":
        ensure(status==="paid", "Chỉ bắt đầu sau khi đối soát thanh toán.");
        change="in_progress";
        message="Your review has started.";
        break;
      case "refund":
        ensure(status==="paid" || status==="in_progress", "Chỉ hoàn tiền cho đơn đã thanh toán và chưa giao.");
        await sql`insert into cart_check.transactions(order_id,kind,reference,amount_cents,reason)
          values(${id},'refund',${cmd.refund},11900,${cmd.reason})`;
        change="refunded";
        message="A full US$119 refund has been recorded. Check the original payment method.";
        break;
      case "cancel":
        ensure(mayReview || status==="awaiting_payment", "Đơn đã thanh toán phải xử lý hoàn tiền.");
        change="cancelled";
        message="Your request has been cancelled. Do not pay any prior invoice.";
        break;
      case "notes":
        await sql`update cart_check.orders set notes=${cmd.notes},minutes=${cmd.minutes} where id=${id}`;
        break;
      case "preview":
      case "deliver": {
        const [report] = await sql`select * from cart_check.reports where order_id=${id} and id=${cmd.reportId}
          and deleted_at is null and coalesce(${order.delivered_at}::timestamptz,created_at) > now()-interval '30 days' for update`;
        ensure(report,"Không tìm thấy tệp còn hiệu lực.",404);
        if (cmd.action==="preview") return report.path as string;
        canDeliver(status,order.delivered_at,at);
        const [counts] = await sql`select count(delivered_at)::int as sent,max(version) as latest from cart_check.reports where order_id=${id}`;
        ensure(!report.delivered_at && counts.sent<2 && counts.latest===report.version,"Chỉ giao bản mới nhất, tối đa một lần đính chính.");
        await sql`update cart_check.reports set delivered_at=now() where id=${report.id}`;
        await sql`update cart_check.orders set delivered_at=coalesce(delivered_at,now()) where id=${id}`;
        change="delivered";
        message=counts.sent ? "Your corrected report is ready." : "Your private report is ready. You have seven days to request a factual correction. Save a copy within 30 days.";
        break;
      }
      case "resend":
        await enqueue(sql,id,"access","Use the new link to view your request.");
        break;
      case "retry": {
        const [email]=await sql`update cart_check.emails set state='pending' where order_id=${id} and id=${cmd.emailId}
          and state='failed' and created_at>now()-interval '23 hours' returning id`;
        ensure(email,"Không thể thử lại email này. Hãy gửi liên kết mới.");
        break;
      }
    }
    if (change) {
      await sql`update cart_check.orders set status=${change},customer_message=${message} where id=${id}`;
      await enqueue(sql,id,change==="delivered"?"report":"update",message!);
    }
    await record(sql,id,cmd.action);
  });
  return preview ? {url:await signReport(preview)} : {ok:true};
}

export async function upload(ref:OrderRef, bytes:Uint8Array) {
  const reportId=randomUUID();
  const path=ref.id+"/"+reportId+".pdf";
  ensure(bytes.length<=4*1024*1024 && Buffer.from(bytes.subarray(0,5)).toString()==="%PDF-" &&
    Buffer.from(bytes.subarray(-1024)).includes("%%EOF"),"PDF không hợp lệ (tối đa 4 MiB).",400);
  await storeReport(path,bytes);
  try {
    await db().begin(async sql=>{
      const order = await locked(sql,ref);
      canDeliver(order.status,order.delivered_at,order.at);
      const [total]=await sql`select count(delivered_at)::int as sent,count(*)::int as n from cart_check.reports where order_id=${ref.id}`;
      ensure(total.sent<2,"Đã dùng hết lượt chỉnh sửa.");
      await sql`insert into cart_check.reports(id,order_id,path,version) values(${reportId},${ref.id},${path},${total.n+1})`;
      await record(sql,ref.id,"upload");
    });
  } catch (error) {
    await removeReport(path).catch(()=>{});
    throw error;
  }
}
