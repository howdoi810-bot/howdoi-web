import { db, mode, readiness, settings } from "@/lib/cart-check/config";
import { stat } from "node:fs/promises";
import { join } from "node:path";

// Read-only deployment check. Verify the files in the server bundle without
// sending requests to a merchant or exposing server paths and configuration.
export const dynamic = "force-dynamic";

export async function GET() {
  const required = ["index.html", "styles.css", "pilot.js", "policies.html", "policies.js", "track.html", "track.js", "support.css", "sample-report.pdf", "media/paprika.webp"];
  const files = await Promise.all(required.map(async file => {
    const info = await stat(join(process.cwd(), "pilots/cart-check/site", file)).catch(() => null);
    return info?.isFile() && info.size > 0;
  }));
  const ready = files.every(Boolean);
  const ordersOpen = ready && readiness().intakeReady && await settings(db()).then(s => mode(s) === "orders").catch(() => false);
  return Response.json({
    service: "Cart Check",
    status: ready ? "ready" : "unavailable",
    ordersOpen
  }, {
    status: ready ? 200 : 503,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
  });
}
