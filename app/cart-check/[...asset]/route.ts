import { readFile, realpath } from "node:fs/promises";
import { join } from "node:path";

const site = join(process.cwd(), "pilots", "cart-check", "site");
const headers = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive"
};

function contentType(name: string) {
  if (name === "policies.html") return "text/html; charset=utf-8";
  if (name === "styles.css" || name === "support.css") return "text/css; charset=utf-8";
  if (["pilot.js","track.js","policies.js"].includes(name)) return "text/javascript; charset=utf-8";
  if (name === "sample-report.pdf") return "application/pdf";
  if (/^fonts\/[a-zA-Z0-9_-]+\.woff2$/.test(name)) return "font/woff2";
  if (/^media\/[a-zA-Z0-9_-]+\.webp$/.test(name)) return "image/webp";
}

export async function GET(_request: Request, { params }: { params: Promise<{ asset: string[] }> }) {
  const missing = () => new Response(null, { status: 404, headers });
  const file = (await params).asset.join("/");
  const name = ["privacy","terms","refund","contact"].includes(file) ? "policies.html" : file;
  if (name === "index.html") return new Response(null, { status: 308, headers: { Location: "/" } });
  const type = contentType(name);
  if (!type) return missing();
  const path = join(site, name);
  try {
    if (await realpath(path) !== path) return missing();
    const body = await readFile(path);
    return new Response(body, { headers: { ...headers, "Content-Type": type } });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return missing();
    throw error;
  }
}
