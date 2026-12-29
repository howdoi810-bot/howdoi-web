// Package only the fictional example and its local assets. Write to stdout so
// an operator can keep the artifact outside the website and source tree.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const bytes = file => readFileSync(new URL("./site/" + file, import.meta.url));
const read = file => bytes(file).toString("utf8").replaceAll("\r\n", "\n");
const data = (file, mime) => "data:" + mime + ";base64," + bytes(file).toString("base64");
const hash = value => "'sha256-" + createHash("sha256").update(value).digest("base64") + "'";

const fonts = ["dm-sans", "fraunces"];
const licenses = fonts.map(font => read("fonts/" + font + "-LICENSE.txt")).join("\n");
const styles = fonts.reduce((css, font) => {
  const path = "fonts/" + font + ".woff2";
  return css.replace(path, data(path, "font/woff2"));
}, read("styles.css"));
const script = read("pilot.js");
const report = data("sample-report.pdf", "application/pdf");

const html = read("index.html")
  .replace("script-src 'self'", "script-src " + hash(script))
  .replace("style-src 'self'", "style-src " + hash(styles))
  .replace("font-src 'self'", "font-src data:")
  .replace('<link rel="stylesheet" href="styles.css">', () => "<style>" + styles + "</style>")
  .replace('<script src="pilot.js" defer></script>', "")
  .replaceAll('href="sample-report.pdf"', () => 'href="' + report + '"')
  .replace(/src="(media\/[a-z0-9-]+\.webp)"/g, (_, file) => 'src="' + data(file, "image/webp") + '"')
  .replace("</body>", () => "<!--\n" + licenses + "\n-->\n<script>" + script + "</script>\n</body>");

process.stdout.write(html);
