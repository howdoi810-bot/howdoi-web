"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, LockKeyhole, RefreshCw, ShieldCheck } from "lucide-react";
import type { Dashboard } from "@/lib/cart-check/contracts";
import Brand from "./Brand";
import Workspace from "./Workspace";
import s from "./admin.module.css";

type Session = "loading" | "unavailable" | "login" | "offline" | Dashboard;
type Payload = FormData | object;

export default function Admin() {
  const [session, setSession] = useState<Session>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/cart-check/admin", { cache: "no-store", signal });
      if (signal?.aborted) return;
      if (response.status === 401) return setSession("login");
      if (response.status === 503) return setSession("unavailable");
      if (!response.ok) throw new Error();
      const dashboard: Dashboard = await response.json();
      if (!signal?.aborted) setSession(dashboard);
    } catch {
      if (!signal?.aborted) setSession("offline");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    // A history restore must check the server session again before showing customer data.
    const check = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setSession("loading");
        void load(controller.signal);
      }
    };
    window.addEventListener("pageshow", check);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", check);
    };
  }, [load]);

  async function run(path: "" | "/login" | "/logout" | "/report", payload?: Payload) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      if (payload) {
        const upload = payload instanceof FormData;
        const response = await fetch("/api/cart-check/admin" + path, {
          method: "POST",
          headers: upload ? undefined : { "Content-Type": "application/json" },
          body: upload ? payload : JSON.stringify(payload),
          cache: "no-store",
        });
        if (response.status === 401 && path !== "/login") {
          setSession("login");
          setError("Phiên làm việc đã hết hạn. Đăng nhập lại để tiếp tục.");
          return;
        }
        const result: { error?: string; url?: string; ok?: boolean } = await response.json();
        if (!response.ok || result.error) {
          setError(result.error || "Không thể thực hiện thao tác. Hãy tải lại dữ liệu và thử lại.");
          return;
        }
        if (result.url) return result.url;
        if (path === "/logout") {
          setSession("login");
          return true;
        }
      }
      await load();
      return true;
    } catch {
      setError("Chưa xác nhận được kết quả. Kiểm tra kết nối và tải lại trước khi thử lại.");
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }

  return <div className={s.shell} lang="vi">
    {typeof session !== "string" ? (
      <Workspace data={session} busy={busy} error={error} clearError={() => setError("")}
        logout={() => run("/logout", {})} reload={() => run("")}
        send={payload => run(payload instanceof FormData ? "/report" : "", payload)} />
    ) : (
      <div className={s.entry}>
        <div className={s.spread}>
          <Brand />
          <a className={s.link} href="/"><ArrowLeft size={16} /> Trang chủ</a>
        </div>
        <div className={s.entryBody}>
          <div className={s.gate}>
            <div className={s.mark}><LockKeyhole size={27} /></div>
            <p className={s.eyebrow}>Cart Check · Nội bộ</p>
            <h1>{session === "login" ? "Đăng nhập quản trị" : "Quản trị Cart Check"}</h1>
            <div role="status">
              {session === "loading" && <p>Đang kiểm tra phiên đăng nhập…</p>}
              {session === "offline" && <p>Chưa thể kết nối với máy chủ. Hãy thử lại sau ít phút.</p>}
              {session === "unavailable" && <p>Trang quản trị chưa sẵn sàng. Khu vực này chỉ dành cho người quản lý Cart Check.</p>}
            </div>
            {error && <p className={s.error} role="alert">{error}</p>}
            {session === "login" && (
              <form className={s.stack} method="post" onSubmit={event => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void run("/login", Object.fromEntries(form));
              }}>
                <label className={s.field}>Email quản trị
                  <input type="email" name="email" autoComplete="username" required />
                </label>
                <label className={s.field}>Mật khẩu
                  <input type="password" name="password" autoComplete="current-password" required />
                </label>
                <label className={s.field}>Mã xác thực
                  <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
                    name="code" placeholder="000000" required />
                  <span className={s.hint}>Nhập 6 chữ số từ ứng dụng xác thực.</span>
                </label>
                <button disabled={busy} className={s.primary}>{busy ? "Đang xác thực…" : "Đăng nhập"} <ArrowRight size={18} /></button>
              </form>
            )}
            {(session === "unavailable" || session === "offline") &&
              <button type="button" onClick={() => void run("")} disabled={busy} className={s.secondary}>
                <RefreshCw size={16} /> {busy ? "Đang kiểm tra…" : "Kiểm tra lại"}
              </button>}
          </div>
          <p className={s.hint}><ShieldCheck size={16} /> Bảo vệ bằng xác thực hai bước</p>
        </div>
      </div>
    )}
  </div>;
}
