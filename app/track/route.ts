import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-static";

export async function GET() {
  return new Response(await readFile(join(process.cwd(), "pilots/cart-check/site/track.html")), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Referrer-Policy":"no-referrer", "X-Robots-Tag":"noindex, nofollow" }
  });
}
