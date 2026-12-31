# Cart Check

This English homepage presents a US$119 mobile product-to-cart review to US Shopify merchants. The AU market is reserved for a separate trial. Everything in the example, including the ROAM storefront, is fictional. The example does not access a merchant store.

## Local use

Run `npm run dev` from the repository root to see Cart Check at `/`. You can also serve the static site alone with Python 3.

```sh
python3 -m http.server 3210 --bind 127.0.0.1 --directory pilots/cart-check/site
```

Visit `http://127.0.0.1:3210/` locally. Use Play demo or choose Paprika, add it to the bag, compare the three widths and select **Show adjustment** at 360 px. The example deliberately clips the subtotal inside the phone. The button ends at 376 CSS pixels in a 360 px viewport, then at 348 px in the adjusted view. The sample PDF describes the same exercise.

The six-step demo restores the visitor's chosen color, cart and width when it closes. **View sample report** opens the evidence for each width, including an adjusted 360 px capture. **Developer notes** offers the reproduction steps and acceptance criteria as copyable text. **PDF pages** shows the five-page report with zoom and keyboard navigation. It includes the seven checks, developer handoff and one evidence page per width. With scripts disabled, the homepage still offers the PDF directly.

**Check store fit** asks about the market, permission and scope. For an eligible example, choose US, written permission and one in-stock product. Enter a public product URL, option and USD price, then review, edit, copy or save the draft. Validation checks the text locally. It cannot confirm a store exists, verify permission or establish product availability. The standalone version keeps the draft in the browser. A download or clipboard copy can outlast the page.

To prepare a local HTML file with the script, product renders, fonts, licenses, report previews and PDF embedded, use Node.js from the repository root. Pick a new destination outside the repository.

```sh
node pilots/cart-check/offline.mjs > ../Cart-Check.html
```

Open the file in a browser with JavaScript enabled. The PDF links download a copy. The browser may require manual copy of the brief when clipboard access is unavailable.

## Checks

With the project's dev dependencies, Python 3 and Playwright Chromium installed, run the following command from the repository root.

```sh
npx playwright test --config pilots/cart-check/playwright.config.mjs
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to a local Chromium binary if needed. Tests start a loopback server on port 3211. They exercise the fictional cart, small and landscape screens, report comparison, PDF, keyboard controls, qualification rules, local file export and the fallback without JavaScript.

## Boundaries

Next.js generates the homepage at build time from `site/index.html` and serves approved files from `site/`. The release flag controls indexing and the sitemap. The homepage is public in either mode. A noindex directive is not an access control.

Only the Next.js homepage checks `/api/cart-check/config` for availability. It defaults to the local worksheet and clears the draft on close. When enabled, **Register interest** or **Request a review** lets an eligible visitor explicitly submit their brief and contact details. Customers confirm their email and use a private link at `/track`. The owner reviews each submission, verifies written permission and handles PayPal manually. The website never visits a merchant store automatically.

See [Cart Check operations](../../docs/CART-OPERATIONS.md) before enabling either mode. Keep customer data, research records, payment details, credentials and private reports outside this public repository.

The ROAM bottle renders and illustrations in **How it works** are bundled as WebP images. Keep the full cart captures (`bag360`, `bag390`, `bag430`, `fixed360`), report page images and PDF in sync with the storefront when changing the example.

The local Latin fonts are Fontsource Variable DM Sans 6.0.0 and Fraunces Italic 6.0.1. See the bundled SIL Open Font License files in `site/fonts`.
