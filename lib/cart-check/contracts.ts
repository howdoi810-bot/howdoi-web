export const statuses = [
  "interested", "pending_review", "needs_information", "awaiting_payment", "paid",
  "in_progress", "delivered", "completed", "declined", "cancelled", "refunded"
] as const;

export type Status = typeof statuses[number];
export type Settings = { acceptInterest: boolean; acceptOrders: boolean; capacity: 1 | 2 };
export type Order = {
  id: string; code: string; version: number; status: Status;
  name: string; email: string; url: string; variant: string; price: string;
  concern: string; timeZone: string; createdAt: string; verifiedAt: string;
  approvedAt: string | null; invoice: string | null; invoiceAt: string | null;
  transaction: string | null; paidAt: string | null; feeCents: number; refund: string | null;
  refundedAt: string | null; dueAt: string | null; deliveredAt: string | null;
  notes: string; minutes: number; customerMessage: string | null;
  reports: {id:string; version:number; createdAt:string; deliveredAt:string|null; expired:boolean}[];
  events: { action:string; createdAt:string }[];
  emails: {id:string; kind:string; state:"pending"|"sent"|"failed"|"sending"|"superseded"; createdAt:string}[];
};
export type Dashboard = {
  settings: Settings; paypalReady: boolean; intakeReady: boolean;
  orders: Order[];
};
export type OrderRef = { id: string; version: number };
export type AdminCommand =
  | ({ action: "settings" } & Settings)
  | (OrderRef & (
      | { action:"approve"; permission:true }
      | { action:"ask"|"decline"; message:string }
      | { action:"reserve" | "invoice"; invoice:string }
      | { action:"paid"; transaction:string; amountCents:11900; feeCents:number; confirmed:true }
      | { action:"cancel"; confirmed:true }
      | { action:"refund"; refund:string; confirmed:true; reason:string }
      | { action:"start"|"resend" }
      | { action:"notes"; notes:string; minutes:number }
      | { action:"preview"|"deliver"; reportId:string }
      | { action:"retry"; emailId:string }
    ));
