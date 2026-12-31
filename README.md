# Cart Check and HowDoI

Cart Check is the homepage at `/` in development, preview and production. The Next.js root handler renders the HTML at build time from `pilots/cart-check/site/`. The backend serves the assets, sample PDF and customer policies under `/cart-check/`. The browser prepares the brief locally. **New requests are closed by default.**

The optional service supports verified interest registrations, US$119 review requests, a Vietnamese owner dashboard at `/admin` and private PDF delivery through `/track`. The owner handles PayPal invoices, payments and refunds manually. Follow [Cart Check operations](docs/CART-OPERATIONS.md) for setup, checks, staged activation and pausing intake.

The HowDoI guide homepage now lives at `/howdoi`. Guides remain at `/guides`, finance tools at `/legacy` and all existing app support and privacy pages retain their URLs.

## Run and check

Use Node.js 22 and npm:

```bash
npm ci
npm run dev
```

Open http://localhost:3000. Restart the dev server after changing Markdown so the content index is rebuilt.

```bash
npm run content:build
npm test
npm run build
npm run typecheck
npx playwright install chromium
npm run test:e2e
npm audit --audit-level=high
```

Stop the dev server before building. The browser suite starts a local production server on port 3000. Its report goes to `playwright-report/` and screenshots to `test-results/`. No command here deploys the site. The inherited `npm run lint` script needs a separately configured ESLint setup.

To test the release indexing setting, use the following commands. Both modes serve Cart Check at the root.

```bash
HOWDOI_PUBLIC_RELEASE=true npm run build
HOWDOI_PUBLIC_RELEASE=true npm run test:e2e
```

Run `npx playwright test --config pilots/cart-check/playwright.config.mjs` for the standalone cart, PDF and brief tests. These use Python 3 and Chromium. See [the Cart Check notes](pilots/cart-check/README.md).

The optional [order workflow test](tests/cart-workflow.test.ts) runs with `npm test` when `CART_TEST_DATABASE_URL` points to a fresh, empty PostgreSQL database on `127.0.0.1` named `cart_test_*`. Use a new disposable database each time. The test applies the application migration, simulates mail and storage, and leaves synthetic records for inspection.

## Deployment checks

The project deploys as a single Next.js application. A connected hosting provider must build the main branch from the repository root with `npm run build`. The public demo works without credentials or a database.

- Check `/` for the Cart Check title and interactive example.
- Expect `GET /api/cart-check/status` to return HTTP 200 and `status: ready` for the required files in its server bundle. A missing file returns 503. Before activation, expect `ordersOpen: false` and `GET /api/cart-check/config` to report mode `closed`.
- Check `/admin`, `/track` and each link in the Cart Check service guide at `/cart-check/terms`.
- Open `/cart-check/sample-report.pdf` and check all five pages against the interactive preview. The asset endpoint serves the site files independently of the status endpoint.
- Verify `/howdoi`, `/guides`, `/support` and `/privacy` before declaring a rollout complete.

## HowDoI features

- English, light-first publication shell, homepage and navigation.
- Server-rendered `/guides` search with shareable, bounded query parameters and category/platform filters derived only from real published content.
- Ordinary Markdown plus safe YAML validation, separate editorial approvals, verification labels, publication dates, archived URLs and a sanitized article renderer.
- Individual code Copy controls, edit-required notices, manual clipboard fallback and Copy guide link.
- `/build-with-me`, its full proposed project-brief form, and a deliberately closed `POST /api/project-enquiries` boundary.
- About, editorial policy, contact-availability page, draft website privacy and terms.
- Canonical metadata, preview noindex and a published-only sitemap after launch approval.
- Original homepage preserved at `/legacy`; existing articles, projects, support and application privacy routes preserved.

## Important route adaptation

The existing `/privacy` page describes policies for the owner's iOS/web applications and may be linked from an app store. It remains unchanged. The HowDoI website privacy notice is at `/website-privacy`. Cart Check uses `/cart-check/privacy`. See `docs/MIGRATION.md`.

## Publishing

See `docs/PUBLISHING.md`. Article sources live in `content/guides/*.md`. The editor-owned `content/editorial.json` grants approval to an exact SHA-256 content digest. Drafts are validated but excluded from `generated/public-guides.json`. Runtime-tested publication requires an approved date, environment and scope.

**This GitHub repository is public.** Website exclusion does not make a committed draft private on GitHub. Keep sensitive drafts, HOLD notes, personal details and secrets outside this repository. There is no private-draft web preview in this release.

## Integration boundaries

The HowDoI Build With Me form is disabled in the UI, and its API always returns HTTP 503 with `success: false`. It does not read, log, store or forward request bodies. This is not a working enquiry delivery service. A provider, approved destination, retention policy, durable rate limiting, idempotency, origin/CSRF handling, server validation and real authorized delivery tests are launch work, not completed features.

Ads and analytics have no active provider or script. `AdSlot` is an intentionally inert integration boundary, not an AdSense implementation or CMP. Enabling advertising requires a separate reviewed implementation; an environment variable alone cannot enable it.

Legacy `/api/subscribe` and `/api/support` are preserved, not repaired or endorsed. Their existing filesystem writes require a hosting-compatible storage review before relying on them. No live legacy form submission was authorized or performed.

## Deployment safety and rollback

`vercel.json` disables automatic Vercel Git deployments specifically for `rebuild/english-guides-preview`. Do not merge, change DNS, activate a public preview, or deploy production without owner approval. The existing canonical setting `https://howdoi.id.vn` is preserved; verify the current apex/www redirect in the hosting account before launch.

`HOWDOI_PUBLIC_RELEASE` defaults to false. The preview is noindex and its sitemap is empty. Noindex is not access control. Do not put sensitive drafts in it.

The maintained CI workflow has read-only repository permission and installs the committed lockfile using `npm ci`. It never commits, deploys or writes to main. It runs unit tests, a Next build, TypeScript checks, Chromium desktop/mobile checks and a dependency audit. The initial lockfile repair history is documented in `docs/CI-NOTES.md`. Verify the actual run results; the presence of tests is not a passing result.

The last main commit before Cart Check is `103c2f9e4c0c8eb991c43e5949020b2fe43f42ca`. Before rolling back, [pause intake and protect existing orders](docs/CART-OPERATIONS.md#pause-and-recovery). Restore a compatible deployment and run the checks again. The earlier HowDoI migration is documented in `docs/MIGRATION.md`.
