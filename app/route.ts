import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { canonical, isPublicRelease } from "@/lib/site";

// Prerender the standalone storefront at the root, outside the HowDoI layout.
// Fail the build if the HTML is missing. All assets are served by /cart-check.
export const dynamic = "force-static";

export async function GET() {
  const source = await readFile(join(process.cwd(), "pilots/cart-check/site/index.html"), "utf8");
  const robots = isPublicRelease() ? "index,follow" : "noindex,nofollow,noarchive";
  const html = source
    .replace("connect-src 'none'", "connect-src 'self'")
    .replace(/(\s(?:src|href)=")(?=media\/|styles\.css"|pilot\.js"|sample-report\.pdf")/g, "$1/cart-check/")
    .replace('<meta name="robots" content="noindex,nofollow,noarchive">', [
      `<meta name="robots" content="${robots}">`,
      `<link rel="canonical" href="${canonical()}">`,
      '<meta property="og:title" content="Cart Check — Mobile cart reviews for Shopify stores">',
      '<meta property="og:type" content="website">',
      `<meta property="og:url" content="${canonical()}">`
    ].join("\n  "));
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": robots }
  });
}
