import type { Metadata } from "next";
import Admin from "./Admin";

export const metadata: Metadata = {
  title: { absolute: "Quản trị | Cart Check" },
  description: "Khu vực quản trị riêng của Cart Check.",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
  openGraph: null,
  twitter: null,
};

export default function AdminPage() {
  return <Admin />;
}
