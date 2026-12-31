import type { Order, Status } from "@/lib/cart-check/contracts";

export const labels: Record<Status, string> = {
  interested: "Quan tâm",
  pending_review: "Chờ duyệt",
  needs_information: "Cần bổ sung",
  awaiting_payment: "Chờ thanh toán",
  paid: "Đã thanh toán",
  in_progress: "Đang kiểm tra",
  delivered: "Đã giao",
  completed: "Hoàn tất",
  declined: "Đã từ chối",
  cancelled: "Đã hủy",
  refunded: "Đã hoàn tiền",
};

export function statusLabel(o: Order) {
  if (o.status === "pending_review" && o.approvedAt) return o.invoice ? "Đã giữ chỗ" : "Đã duyệt";
  return labels[o.status];
}

export const active = (o: Order) => ["awaiting_payment", "paid", "in_progress"].includes(o.status)
  || (o.status === "pending_review" && Boolean(o.invoice));
export const reviewing = (o: Order) => ["interested", "pending_review", "needs_information"].includes(o.status);
export const paid = (o: Order) => Boolean(o.paidAt);
export const refunded = (o: Order) => Boolean(o.refundedAt);
export const failed = (o: Order) => o.emails.some(mail => mail.state === "failed");
export const invoiceLimit = (o: Order) => o.invoiceAt ? Date.parse(o.invoiceAt) + 48 * 3600000 : null;
export const correctionLimit = (o: Order) => o.deliveredAt ? Date.parse(o.deliveredAt) + 7 * 86400000 : null;
export const due = (o: Order) => o.status === "awaiting_payment" ? invoiceLimit(o) : o.dueAt ? Date.parse(o.dueAt) : null;
export const serviceCents = 11900;

export function when(value: string | number | null, timeZone = "Asia/Ho_Chi_Minh") {
  if (!value) return "—";
  return new Date(value).toLocaleString("vi-VN", {
    timeZone,
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function money(cents: number) {
  return (cents / 100).toLocaleString("en-US", {
    style: "currency", currency: "USD", minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  });
}

export function net(o: Order) {
  return (paid(o) && !refunded(o) ? serviceCents : 0) - o.feeCents;
}
