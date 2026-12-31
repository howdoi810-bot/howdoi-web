import { useEffect, useState } from "react";
import {
  ArrowRight, ArrowUpRight, ChevronRight, CircleAlert, Inbox, LayoutDashboard, LogOut,
  ReceiptText, RefreshCw, Search, Settings2, ShoppingBag, Wallet,
} from "lucide-react";
import { statuses, type AdminCommand, type Dashboard, type Order } from "@/lib/cart-check/contracts";
import Brand from "./Brand";
import OrderDetail from "./OrderDetail";
import { active, due, failed, labels, money, net, paid, refunded, reviewing, serviceCents, statusLabel, when } from "./format";
import s from "./admin.module.css";

export type Send = (payload: AdminCommand | FormData) => Promise<true | string | undefined>;
type WorkspaceProps = {
  data: Dashboard; busy: boolean; error: string; clearError: () => void;
  send: Send; logout: () => void; reload: () => void;
};

const screens = [
  { title: "Tổng quan", icon: LayoutDashboard },
  { title: "Đơn hàng", icon: ShoppingBag },
  { title: "Tài chính", icon: Wallet },
  { title: "Cài đặt", icon: Settings2 },
];
const filters: Record<string, (order: Order) => boolean> = {
  all: () => true, active, reviewing, failed,
};
const matches = (order: Order, query: string) => [order.name, order.email, order.code, order.url, order.variant, order.invoice, order.transaction]
  .some(field => field?.toLowerCase().includes(query.trim().toLowerCase()));

export default function Workspace({ data, busy, error, clearError, send, logout, reload }: WorkspaceProps) {
  const [screen, setScreen] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [current, setCurrent] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  const { orders, settings, paypalReady, intakeReady } = data;
  const selected = orders.find(o => o.id === current);
  const waiting = orders.filter(reviewing);
  const scheduled = orders.filter(active).sort((a, b) => (due(a) ?? Infinity) - (due(b) ?? Infinity));
  const room = Math.max(0, settings.capacity - scheduled.length);
  const deliveryDates = scheduled.filter(o => o.dueAt).map(o => Date.parse(o.dueAt!));
  const overlap = deliveryDates.length > 1 && Math.abs(deliveryDates[1] - deliveryDates[0]) < 86400000;
  const receipts = orders.filter(paid);
  const returns = receipts.filter(refunded);
  const netTotal = receipts.reduce((sum, order) => sum + net(order), 0);
  const fees = receipts.reduce((sum, order) => sum + order.feeCents, 0);
  const minutes = orders.reduce((sum, order) => sum + order.minutes, 0);
  const issues = orders.filter(failed);
  const accepting = intakeReady && settings.acceptInterest;
  const live = accepting && paypalReady && settings.acceptOrders;
  const state = live ? "Đang nhận đơn" : accepting ? "Chỉ nhận đăng ký" : "Đang tạm đóng";
  const financial = screen === 2;
  const overview = screen === 0;
  const rows = (financial ? receipts : orders)
    .filter(order => matches(order, query) && (filters[filter] ? filters[filter](order) : order.status === filter))
    .sort((a, b) => Date.parse(financial ? b.paidAt! : b.createdAt) - Date.parse(financial ? a.paidAt! : a.createdAt));

  function navigate(index: number, next = "all") {
    setScreen(index);
    setFilter(next);
    setQuery("");
    setSaved(false);
    clearError();
    window.scrollTo(0, 0);
  }
  function open(id?: string) {
    if (busy) return;
    clearError();
    setCurrent(id);
  }

  return <>
    <div className={s.top}>
      <div className={s.bar}>
        <Brand />
        <nav aria-label="Quản trị Cart Check">
          {screens.map(({ title, icon: Icon }, i) => <button key={title} type="button" aria-current={i === screen ? "page" : undefined}
            onClick={() => navigate(i)} disabled={busy}><Icon size={17} />{title}</button>)}
        </nav>
        <div className={s.tools}>
          <button title="Tải lại dữ liệu" aria-label="Tải lại dữ liệu" className={s.icon} disabled={busy} onClick={() => { setSaved(false); reload(); }}><RefreshCw size={17} /></button>
          <button title="Đăng xuất" aria-label="Đăng xuất" className={s.icon} disabled={busy} onClick={logout}><LogOut size={18} /></button>
        </div>
      </div>
    </div>
    <div className={s.workspace}>
      <div className={s.heading}>
        <div>
          <h1>{screens[screen].title}</h1>
          <p>Thị trường Mỹ · USD · Giờ Việt Nam</p>
        </div>
        <button type="button" className={s.availability} onClick={() => navigate(3)} disabled={busy} data-live={accepting}>
          {state} <ChevronRight size={16}/>
        </button>
      </div>
      {error && !selected && <p className={s.error} role="alert">{error}</p>}
      {overview && <>
        <div className={s.stats}>
          <button className={s.balance} type="button" onClick={() => navigate(2)}>
            <span className={s.spread}>Thực nhận <ArrowUpRight size={19} /></span>
            <b>{money(netTotal)}</b>
            <small>Sau phí và hoàn tiền</small>
          </button>
          <button type="button" onClick={() => navigate(1, "reviewing")}>
            <span className={s.spread}>Cần xử lý <ArrowUpRight size={18} /></span>
            <b>{waiting.length}</b>
            <small>{orders.length} yêu cầu đã xác minh</small>
          </button>
          <button type="button" onClick={() => navigate(2)}>
            <span className={s.spread}>Tỷ lệ thanh toán <ArrowUpRight size={18} /></span>
            <b>{orders.length ? (100 * receipts.length / orders.length).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%" : "—"}</b>
            <small>{receipts.length} đơn đã trả tiền</small>
          </button>
          <button type="button" onClick={() => navigate(1, "active")}>
            <span className={s.spread}>Chỗ còn trống <ArrowUpRight size={18} /></span>
            <b>{room} <small>/ {settings.capacity}</small></b>
            <small>{scheduled.length} đơn đang xử lý</small>
          </button>
        </div>
        {issues.length > 0 && <button className={s.alertRow} onClick={() => navigate(1, "failed")}>
          <CircleAlert size={20}/><span>{issues.length} đơn có email gửi lỗi</span><ArrowRight size={17}/>
        </button>}
        <section className={s.panel}>
          <div className={s.spread}>
            <h2>Lịch xử lý</h2>
            <button className={s.link} onClick={() => navigate(1, "active")}>Xem đơn <ArrowRight size={16}/></button>
          </div>
          {overlap && <p className={s.warning}>Hai hạn giao cách nhau dưới 24 giờ. Kiểm tra lại lịch trước khi nhận thêm đơn.</p>}
          {scheduled.length === 0 && <p className={s.muted}>Chưa có hóa đơn chờ thanh toán hoặc báo cáo cần giao.</p>}
          {scheduled.map(o => {
            const limit = due(o);
            const invoice = o.status === "awaiting_payment";
            const overdue = limit !== null && limit <= now;
            const title = invoice ? overdue ? "Cần đối soát hóa đơn" : "Kiểm tra hóa đơn" : overdue ? "Quá hạn giao" : "Hạn giao";
            return <button key={o.id} className={s.task} onClick={() => open(o.id)}>
              <strong>{o.code}</strong><span>{o.name}</span><span className={overdue ? s.late : s.muted}>{limit ? title + " · " + when(limit) : "Đã giữ chỗ · Chờ gửi hóa đơn"}</span><ChevronRight size={18}/>
            </button>;
          })}
        </section>
      </>}
      {financial && <section className={s.stats} aria-label="Số liệu toàn kỳ">
        <div className={s.balance}>Thực nhận<b>{money(netTotal)}</b><small>{minutes} phút đã ghi nhận</small></div>
        <div>Đã thu<b>{money(receipts.length * serviceCents)}</b><small>{receipts.length} đơn thanh toán</small></div>
        <div>Phí giao dịch<b>{money(fees)}</b><small>Phí đã ghi trên từng đơn</small></div>
        <div>Đã hoàn<b>{money(returns.length * serviceCents)}</b><small>{returns.length} đơn hoàn đủ</small></div>
      </section>}
      {screen === 3 ? (
        <form className={s.panel} key={JSON.stringify(settings)} onChange={() => setSaved(false)} onSubmit={async e => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const ok = await send({
            action:"settings", acceptInterest:form.has("interest"), acceptOrders:form.has("orders"),
            capacity:form.get("capacity") === "1" ? 1 : 2,
          });
          setSaved(Boolean(ok));
        }}>
          <div className={s.stack}>
            <h2>Nhận yêu cầu và thanh toán</h2>
            <p className={s.muted}>Tạm đóng chỉ ngăn yêu cầu mới. Tiếp tục xử lý các đơn đã nhận.</p>
            {!intakeReady && <p className={s.warning}>Hoàn tất cấu hình đăng ký, email và thông báo quyền riêng tư trước khi mở.</p>}
            <label className={s.check}><input name="interest" type="checkbox" disabled={!intakeReady} defaultChecked={accepting}/>Nhận đăng ký quan tâm</label>
            <label className={s.check}><input name="orders" type="checkbox" disabled={!intakeReady || !paypalReady} defaultChecked={live}/>Nhận đơn trả phí sau khi duyệt</label>
            <p className={s.hint}>{paypalReady ? "Để mở bán, bật cả hai lựa chọn. Hóa đơn PayPal được tạo và gửi thủ công." : "Chưa xác nhận PayPal Business có thể nhận USD và rút tiền. Chức năng nhận đơn trả phí đang khóa."}</p>
            <label className={s.field}>Số đơn đang xử lý tối đa
              <select name="capacity" defaultValue={settings.capacity}>
                <option value="1" disabled={scheduled.length > 1}>1 đơn</option>
                <option value="2">2 đơn</option>
              </select>
              <span className={s.hint}>Bao gồm cả đơn đang chờ khách thanh toán.</span>
            </label>
            <div className={s.row}>
              <button type="submit" className={s.primary} disabled={busy}>Lưu cài đặt</button>
              {saved && <p role="status">Đã lưu cài đặt.</p>}
            </div>
          </div>
        </form>
      ) : (
        <section className={s.panel}>
          <div className={s.spread}>
            <h2>{overview ? "Yêu cầu mới nhất" : financial ? "Giao dịch PayPal" : "Danh sách yêu cầu"}</h2>
            {overview && <button className={s.link} onClick={() => navigate(1)}>Tất cả <ArrowRight size={16}/></button>}
            {!overview && <span className={s.hint}>{rows.length} kết quả</span>}
          </div>
          {!overview && <div className={s.search}>
            <label><Search size={18} />
              <input type="search" placeholder="Tên, email, mã đơn, hóa đơn…" value={query} onChange={e => setQuery(e.target.value)} aria-label="Tìm đơn" />
            </label>
            <select aria-label="Lọc trạng thái" value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang xử lý</option>
              {!financial && <option value="reviewing">Cần xử lý trước khi gửi hóa đơn</option>}
              <option value="failed">Email gửi lỗi</option>
              {statuses.filter(k => !financial || ["paid", "in_progress", "delivered", "completed", "refunded"].includes(k))
                .map(k => <option key={k} value={k}>{k === "pending_review" ? "Đang xét duyệt hoặc chuẩn bị hóa đơn" : labels[k]}</option>)}
            </select>
          </div>}
          {rows.length === 0 && <div className={s.empty}>
            {financial ? <ReceiptText size={28}/> : <Inbox size={28}/>}
            <h3>{query || filter !== "all" ? "Không tìm thấy đơn phù hợp" : financial ? "Chưa có giao dịch" : "Chưa có yêu cầu"}</h3>
            {query || filter !== "all" ? <button className={s.link} onClick={() => navigate(screen)}>Xóa bộ lọc</button> :
              <p className={s.muted}>{financial ? "Giao dịch sẽ hiển thị sau khi đối soát." : "Yêu cầu sẽ hiển thị sau khi khách xác minh email."}</p>}
          </div>}
          {rows.length > 0 && <div className={s.orders}>
            <div className={s.columns} aria-hidden>
              <span>Mã đơn</span><span>Khách hàng</span><span>Trạng thái</span>
              <span>{financial ? "Thực nhận" : "Ngày tạo"}</span>
            </div>
            {(overview ? rows.slice(0, 5) : rows).map(o => <button type="button" className={s.order} key={o.id} onClick={() => open(o.id)}>
              <strong>{o.code}</strong>
              <span>{o.name}<small>{o.email}</small></span>
              <span className={s.badge} data-state={o.status}>{statusLabel(o)}{failed(o) && <CircleAlert aria-label="Email lỗi" size={14}/>}</span>
              <span>{financial ? money(net(o)) : when(o.createdAt)}</span>
              <ChevronRight size={17} />
            </button>)}
          </div>}
        </section>
      )}
    </div>
    {selected && <OrderDetail key={selected.id} order={selected} busy={busy} error={error} clearError={clearError}
      send={send} onClose={() => open()} live={live} room={room} now={now}/>}
  </>;
}
