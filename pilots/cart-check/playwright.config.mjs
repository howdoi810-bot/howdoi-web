import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseURL = "http://127.0.0.1:3211";

export default defineConfig({
  testMatch: "pilot.spec.mjs",
  outputDir: join(tmpdir(), "cart-check-results"),
  webServer: {
    command: "python3 -m http.server 3211 --bind 127.0.0.1 --directory site",
    url: baseURL,
  },
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1366, height: 860 } } },
    { name: "mobile", use: { viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true } },
  ],
});
