import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowUpRight, FileText, Mail, X } from "lucide-react";
import type { AdminCommand, Order } from "@/lib/cart-check/contracts";
import { correctionLimit, invoiceLimit, money, net, reviewing, serviceCents, statusLabel, when } from "./format";
import type { Send } from "./Workspace";
import s from "./admin.module.css";

type Props = {
  order: Order; busy: boolean; error: string; clearError: () => void;
  send: Send; onClose: () => void; live: boolean; room: number; now: number;
};
const eventNames: Record<string, string> = {
  ask: "Yêu cầu bổ sung", approve: "Duyệt phạm vi", decline: "Từ chối", invoice: "Ghi nhận hóa đơn",
  paid: "Xác nhận thanh toán", cancel: "Hủy đơn", refund: "Ghi nhận hoàn tiền", start: "Bắt đầu kiểm tra",
  notes: "Lưu ghi chú", deliver: "Giao báo cáo", retry: "Gửi lại email", resend: "Cấp liên kết mới",
  reserve: "Giữ chỗ theo mã hóa đơn", submitted: "Gửi yêu cầu", complete: "Hoàn tất",
  verified: "Xác minh email", upload: "Tải lên báo cáo",
};
const kindNames: Record<string, string> = {
  verify: "Xác minh", owner: "Thông báo nội bộ", received: "Xác nhận yêu cầu",
  update: "Cập nhật đơn", report: "Giao báo cáo", access: "Liên kết riêng",
};
const deliveryNames = { pending: "Chờ gửi", sent: "Đã gửi", failed: "Lỗi", sending: "Đang gửi", superseded: "Đã có cập nhật mới hơn" };

type OrderCommand = Exclude<AdminCommand, { action:"settings" }>;
type CommandWithoutRef<T> = T extends unknown ? Omit<T, "id" | "version"> : never;
type Command = CommandWithoutRef<OrderCommand>;
type Submit = (input: Command | FormData) => Promise<void>;

function Action({ label, confirm, danger, children, command, submit }: {
  label: string; confirm?: string; danger?: boolean; children?: ReactNode;
  command: (fields: FormData) => Command; submit: Submit;
}) {
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submit(command(new FormData(event.currentTarget)));
  }
  return (
    <form className={s.stack} onSubmit={handle}>
      {children}
      {confirm && <label className={s.check}><input required type="checkbox" />{confirm}</label>}
      <button className={danger ? s.danger : s.primary} type="submit">{label}</button>
    </form>
  );
}

function Reference({ label }: { label: string }) {
  return <label className={s.field}>{label}
    <input name="reference" required pattern="[a-zA-Z0-9_\-]{3,80}" minLength={3} maxLength={80}
      title="Nhập 3 đến 80 ký tự, gồm chữ cái không dấu, số, gạch ngang hoặc gạch dưới." autoComplete="off" />
  </label>;
}

function Steps({ order: o, live, room, submit, now }: Pick<Props,"order"|"live"|"room"|"now"> & { submit: Submit }) {
  const limit = invoiceLimit(o);
  return <div className={s.stack}>
    {reviewing(o) && <>
      {!live ? <p className={s.warning}>Chức năng nhận đơn trả phí đang đóng. Chỉ xử lý các đăng ký quan tâm.</p>
        : room === 0 && !o.invoice ? <p className={s.warning}>Đã hết chỗ. Chờ một đơn kết thúc trước khi nhận thêm đơn.</p>
        : !o.approvedAt ? <Action submit={submit} command={() => ({ action: "approve", permission: true })}
          label="Duyệt yêu cầu"
          confirm="Đã có xác nhận bằng văn bản từ đại diện cửa hàng về phạm vi, quyền thử giỏ hàng và chụp ảnh riêng tư.">
          <p className={s.muted}>Kiểm tra sản phẩm công khai, đúng biến thể và giá USD. Thống nhất kênh giao, hạn giao và điều kiện hoàn tiền trước khi thu tiền.</p>
        </Action>
        : !o.invoice ? <Action submit={submit} command={fields => ({ action: "reserve", invoice: String(fields.get("reference")) })}
            label="Giữ chỗ trước khi gửi hóa đơn" confirm="Đã tạo bản nháp 119 USD trên PayPal Business và chưa gửi cho khách.">
            <p className={s.muted}>Chỉ gửi hóa đơn sau khi hệ thống xác nhận giữ chỗ thành công.</p>
            <Reference label="Mã hóa đơn PayPal trên bản nháp" />
          </Action>
        : <Action submit={submit} command={() => ({action: "invoice", invoice: o.invoice!})}
            label="Xác nhận đã gửi hóa đơn" confirm="Đã gửi đúng hóa đơn 119 USD cho khách qua PayPal Business.">
            <p className={s.notice}>Đã giữ chỗ. Gửi hóa đơn {o.invoice} cho {o.email} qua PayPal, rồi xác nhận bên dưới.</p>
          </Action>}
      {!o.invoice && (["ask","decline"] as const).map(action => <details key={action} className={s.disclosure}>
        <summary>{action === "ask" ? "Yêu cầu bổ sung thông tin" : "Từ chối yêu cầu"}</summary>
        <Action submit={submit} danger={action === "decline"} label={action === "ask" ? "Gửi yêu cầu bổ sung" : "Xác nhận từ chối và gửi email"}
          command={fields => ({ action, message: String(fields.get("message")).trim() })}>
          <label className={s.field}>Lời nhắn cho khách bằng tiếng Anh
            <textarea name="message" required minLength={3} maxLength={500} />
          </label>
          {action === "ask" && <p className={s.hint}>Khách trả lời qua email. Đơn cần duyệt lại khi đủ thông tin.</p>}
        </Action>
      </details>)}
    </>}
    {o.status === "awaiting_payment" && <>
      {limit && <p className={limit <= now ? s.warning : s.muted}>
        {limit <= now ? "Đã qua 48 giờ. Kiểm tra thanh toán hoặc xác nhận hủy hóa đơn trước khi giải phóng chỗ." :
          "Kiểm tra lại hóa đơn sau 48 giờ, vào " + when(limit) + " (giờ Việt Nam)."}
      </p>}
      <Action submit={submit} command={fields => ({
        action:"paid", transaction:String(fields.get("reference")), amountCents:serviceCents,
        feeCents:Math.round(Number(fields.get("fee")) * 100), confirmed:true,
      })} label="Xác nhận đã thanh toán" confirm="Đã kiểm tra đúng mã hóa đơn và nhận đủ 119 USD trong tài khoản PayPal Business.">
        <Reference label="Mã giao dịch PayPal" />
        <label className={s.field}>Phí giao dịch (USD)
          <input type="number" name="fee" inputMode="decimal" min="0" max="119" step=".01" required />
        </label>
        <p className={s.hint}>Xác nhận sẽ thiết lập hạn giao sau hai ngày làm việc. Không dựa vào ảnh chụp biên nhận.</p>
      </Action>
    </>}
    {o.status === "paid" && <Action submit={submit} label="Bắt đầu kiểm tra" command={() => ({action:"start"})}
      confirm="Đã kiểm tra phạm vi được phép và hạn giao với khách." />}
    {(reviewing(o) || o.status === "awaiting_payment") && <details className={s.disclosure}>
      <summary>Hủy đơn</summary>
      <Action submit={submit} danger command={() => ({ action:"cancel", confirmed:true })} label="Xác nhận hủy đơn"
        confirm={o.invoice ? "Đã kiểm tra không có thanh toán và xác nhận hóa đơn bị hủy hoặc hết hiệu lực trên PayPal." : "Đã xác nhận yêu cầu hủy."}/>
    </details>}
    {(o.status === "paid" || o.status === "in_progress") && <details className={s.disclosure}>
      <summary>Ghi nhận hoàn tiền</summary>
      <Action submit={submit} danger label="Ghi nhận đã hoàn đủ"
        command={fields => ({action:"refund", refund:String(fields.get("reference")), reason:String(fields.get("reason")).trim(), confirmed:true})}
        confirm="Đã hoàn đủ 119 USD trên PayPal và đối chiếu giao dịch.">
        <p className={s.warning}>Hoàn tiền trực tiếp trên PayPal trước khi ghi nhận. Thao tác tại đây chỉ cập nhật sổ đơn.</p>
        <Reference label="Mã hoàn tiền PayPal" />
        <label className={s.field}>Lý do hoàn tiền bằng tiếng Anh
          <textarea name="reason" minLength={3} maxLength={500} required />
        </label>
      </Action>
    </details>}
  </div>;
}

function Reports({ order: o, now, submit, link }: { order: Order; now: number; submit: Submit; link?: string }) {
  const deadline = correctionLimit(o);
  const canSend = o.status === "in_progress" || (o.status === "delivered" && deadline && deadline > now &&
    o.reports.filter(r => r.deliveredAt).length < 2);
  const draft = o.reports.filter(r => !r.deliveredAt && !r.expired).sort((a,b) => b.version - a.version)[0];
  return <div className={s.stack}>
    {deadline && <p className={s.hint}>Hết hạn chỉnh sửa lúc {when(deadline)}. Chỉ sửa dữ kiện một lần trong 7 ngày.</p>}
    {canSend && <form className={s.stack} onSubmit={event => {
      event.preventDefault();
      void submit(new FormData(event.currentTarget));
    }}>
      <label className={s.field}>{o.status === "delivered" ? "Bản chỉnh sửa" : "Báo cáo riêng"} (PDF, tối đa 4 MiB)
        <input type="file" name="file" accept=".pdf,application/pdf" required onChange={event => {
          const input = event.currentTarget;
          input.setCustomValidity((input.files?.[0]?.size ?? 0) > 4194304 ? "Chọn PDF không quá 4 MiB." : "");
        }} />
      </label>
      <button className={s.secondary} type="submit">Lưu bản nháp PDF</button>
    </form>}
    {o.reports.length === 0 && <p className={s.muted}>Chưa có báo cáo. Có thể tải tệp lên khi bắt đầu kiểm tra.</p>}
    {o.reports.map(r => <div key={r.id} className={s.spread}>
      <div><b>Phiên bản {r.version}</b><p className={s.hint}>{r.expired ? "Đã hết hạn" : r.deliveredAt ? "Đã giao" : "Bản nháp"} · {when(r.deliveredAt ?? r.createdAt)}</p></div>
      {!r.expired && <button className={s.link} type="button" onClick={() => void submit({ action:"preview", reportId:r.id })}>
        <FileText size={16} /> Xem bản {r.version}
      </button>}
    </div>)}
    {link && <a href={link} target="_blank" rel="noopener noreferrer" className={s.secondary}>Mở PDF trong 15 phút <ArrowUpRight size={16} /></a>}
    {canSend && draft && <Action command={() => ({action:"deliver", reportId:draft.id})}
      submit={submit} label={"Giao bản " + draft.version + " qua email"}
      confirm={"Đã kiểm tra bản " + draft.version + ", che dữ liệu nhạy cảm và xác nhận đúng người nhận."}/>}
  </div>;
}

const tabs = ["Xử lý", "Báo cáo", "Ghi chú", "Lịch sử"];

export default function OrderDetail({ order:o, busy, error, clearError, send, onClose, live, room, now }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(0);
  const [link, setLink] = useState<string>();
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  async function submit(input: Command | FormData) {
    setLink(undefined);
    setFeedback("");
    if (input instanceof FormData) {
      input.set("id", o.id);
      input.set("version", String(o.version));
    }
    const result = await send(input instanceof FormData ? input : {id:o.id,version:o.version,...input});
    if (typeof result === "string") {
      setLink(result);
      setFeedback("Đã tạo liên kết xem PDF.");
    } else if (result) setFeedback("Đã cập nhật đơn " + o.code + ".");
  }

  return (
    <dialog className={s.drawer} ref={dialog} aria-labelledby="order-title" onCancel={event => {event.preventDefault(); onClose();}}>
      <div className={s.spread}>
        <h2 id="order-title">{o.code}</h2>
        <button type="button" className={s.icon} aria-label="Đóng chi tiết" disabled={busy} onClick={onClose}><X size={18}/></button>
      </div>
      <div className={s.row}><span className={s.badge} data-state={o.status}>{statusLabel(o)}</span><span className={s.hint}>{when(o.createdAt)} · Giờ Việt Nam</span></div>
      <div className={s.tabBar}>
        {tabs.map((title,i) => <button key={title} type="button" disabled={busy} aria-pressed={tab === i}
          onClick={() => {setTab(i);clearError();setFeedback("");setLink(undefined);}}>{title}</button>)}
      </div>
      {error && <p className={s.error} role="alert">{error}</p>}
      {feedback && <p className={s.notice} role="status">{feedback}</p>}
      <fieldset disabled={busy} key={o.version} className={s.content}>
        <div className={s.stack}>
          <div><h3>{o.name}</h3><p className={s.muted}>{o.email}</p></div>
          {tab === 0 && <>
            <dl className={s.facts}>
              <div><dt>Sản phẩm</dt><dd>{o.url}</dd></div>
              <div><dt>Biến thể</dt><dd>{o.variant} · {o.price} USD</dd></div>
              {o.concern && <div><dt>Câu hỏi</dt><dd>{o.concern}</dd></div>}
              <div><dt>Xác minh email</dt><dd>{when(o.verifiedAt)}</dd></div>
              {o.approvedAt && <div><dt>Duyệt lúc</dt><dd>{when(o.approvedAt)}</dd></div>}
              {o.invoice && <div><dt>Hóa đơn</dt><dd>{o.invoice} · {o.invoiceAt ? when(o.invoiceAt) : "Bản nháp"}</dd></div>}
              {o.transaction && <div><dt>Giao dịch</dt><dd>{o.transaction} · {when(o.paidAt)}</dd></div>}
              {o.refund && <div><dt>Hoàn tiền</dt><dd>{o.refund} · {when(o.refundedAt)}</dd></div>}
              {o.paidAt && <div><dt>Thực nhận</dt><dd>{money(net(o))} · Phí {money(o.feeCents)}</dd></div>}
              {o.dueAt && <>
                <div><dt>Hạn giao</dt><dd>{when(o.dueAt)} (Việt Nam)</dd></div>
                <div><dt>Giờ khách</dt><dd>{when(o.dueAt,o.timeZone)} ({o.timeZone})</dd></div>
              </>}
              {o.deliveredAt && <div><dt>Đã giao</dt><dd>{when(o.deliveredAt)}</dd></div>}
              {o.customerMessage && <div><dt>Lời nhắn</dt><dd>{o.customerMessage}</dd></div>}
            </dl>
            <Steps order={o} submit={submit} live={live} room={room} now={now} />
            {(o.status === "in_progress" || o.reports.length > 0) && <button type="button" className={s.secondary} onClick={() => setTab(1)}>Quản lý báo cáo <FileText size={17}/></button>}
          </>}
          {tab === 1 && <Reports order={o} now={now} submit={submit} link={link} />}
          <div hidden={tab !== 2}>
            <Action submit={submit} label="Lưu ghi chú" command={fields => ({
              action:"notes", notes:String(fields.get("notes")), minutes:Number(fields.get("minutes")),
            })}>
              <label className={s.field}>Ghi chú nội bộ
                <textarea name="notes" maxLength={3000} rows={5} defaultValue={o.notes} />
                <span className={s.hint}>Chỉ lưu thông tin cần cho việc xử lý đơn. Không ghi mật khẩu hoặc thông tin thanh toán nhạy cảm.</span>
              </label>
              <label className={s.field}>Tổng số phút đã làm
                <input name="minutes" type="number" inputMode="numeric" defaultValue={o.minutes} min="0" max="60000" step="1" required />
              </label>
            </Action>
          </div>
          {tab === 3 && <>
            <h3 className={s.row}><Mail size={18} /> Email</h3>
            {o.emails.map(email => <div className={s.spread} key={email.id}>
              <div><b>{kindNames[email.kind] ?? email.kind}</b><p className={s.hint}>{deliveryNames[email.state]} · {when(email.createdAt)}</p></div>
              {email.state === "failed" && (now - Date.parse(email.createdAt) < 23*3600000 ?
                <button type="button" className={s.secondary} onClick={() => void submit({action:"retry",emailId:email.id})}>Thử lại</button>
                : <span className={s.hint}>Đã quá hạn thử lại</span>)}
            </div>)}
            <Action submit={submit} command={() => ({action:"resend"})}
              label="Gửi lại liên kết" confirm="Gửi liên kết riêng mới, hiệu lực 7 ngày, đến email của khách." />
            <h3>Hoạt động</h3>
            {o.events.map((event, index) => <div key={index} className={s.spread}>
              <span>{eventNames[event.action] ?? event.action}</span>
              <small className={s.hint}>{when(event.createdAt)}</small>
            </div>)}
          </>}
        </div>
      </fieldset>
    </dialog>
  );
}
