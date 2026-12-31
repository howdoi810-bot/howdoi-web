# Operating Cart Check

The pilot covers one US Shopify product variant for US$119. Deploying the homepage leaves intake closed on a fresh setup. Only the designated owner can operate the dashboard. All PayPal actions happen manually in PayPal Business. The dashboard records the outcome.

## Set up the production server

Use [.env.example](../.env.example) as a list of names. Keep production credentials in Vercel's **Production** environment. Redeploy after changes. Leave both verification flags false during setup. Vercel previews disable the service. For a local rehearsal use separate test resources and an ignored `.env.local`.

1. Create a dedicated Supabase project. Run [the database migration](../supabase/migrations/202612300001_cart_check.sql) and then [the storage migration](../supabase/migrations/202612300002_storage.sql) once as the project database owner. Stop on a schema or bucket collision. Keep `cart_check` outside the exposed API schemas and `cart-reports` private.
2. For `CART_DATABASE_URL`, copy the project's PostgreSQL **transaction pooler** URI for the migration owner, usually port 6543. URL-encode the password. Omit the `sslmode` query parameter. The server verifies TLS and disables prepared statements. The owner connection can access all application records.
3. Follow [owner enrollment and provider setup](CART-AUTH.md) for `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `CART_ADMIN_UID`. Disable public signups. Enroll the owner's authenticator locally. Keep the password and authenticator seed off the server.
4. Set `CART_SITE_ORIGIN` to the exact HTTPS origin visitors reach after redirects, with no path. Confirm that both the apex and www host lead there. POST requests require that origin. For local tests use the matching loopback origin, such as `http://localhost:3000`.
5. Generate independent random values for `CART_LINK_SECRET` (at least 32 characters) and `CRON_SECRET` (at least 16). Keep the link secret stable across deployments. Vercel Cron uses `CRON_SECRET` as the bearer token. [vercel.json](../vercel.json) schedules `GET /api/cart-check/maintenance` daily at 04:00 UTC. Check cron logs for successful runs. An unauthenticated call should return 401.
6. Verify a Resend domain and disable link tracking. Set `RESEND_API_KEY`, a plain sender address in `CART_MAIL_FROM` and an approved, monitored public reply address in `CART_CONTACT_EMAIL`. The config endpoint publishes a valid contact address even while closed.

## Open in stages

Check the privacy, terms, refund and contact pages under `/cart-check/` against actual operations. Test with synthetic data and an owner-controlled mailbox in an isolated environment first. Check that password alone cannot open `/admin`, a fresh TOTP code works and logout removes access. Confirm inbox delivery, private links and maintenance. Record no real financial transactions during tests.

The verification flags are owner declarations. The software cannot check provider eligibility or inbox delivery. `HOWDOI_PUBLIC_RELEASE` controls indexing separately.

| Stage | Production settings | Expected result after refreshing |
| --- | --- | --- |
| Closed | Both dashboard switches off | Local brief and sample report only |
| Interest | After setup and policy review, set `CART_INTAKE_VERIFIED=true`, redeploy and enable **Nhận đăng ký quan tâm** under **Cài đặt** | **Register interest** with no booking |
| Orders | Verify PayPal Business invoicing, USD receipt, fees, refunds and withdrawals. Set `CART_PAYPAL_VERIFIED=true`, redeploy and enable **both** switches, including **Nhận đơn trả phí sau khi duyệt** | **Request a review** with manual approval |

Save dashboard changes and verify `GET /api/cart-check/config` returns `closed`, `interest` or `orders` as intended. The `ready` status at `/api/cart-check/status` checks bundled files. Check actual provider operation separately.

## Process a request

1. Confirm the customer can verify their email before the request appears in **Đơn hàng**. Use English for messages. Ask for missing information by email. Interest alone gives no permission to test. Obtain written authorization for the specific variant, guest cart actions and private screenshots. Agree scope, delivery and refund terms before approval.
2. Create an **unsent** US$119 invoice draft. Enter its unique PayPal reference under **Giữ chỗ trước khi gửi hóa đơn**. Only send the matching draft after reservation succeeds, then choose **Xác nhận đã gửi hóa đơn**. If the outcome is unclear, reload and reconcile the reference with PayPal before retrying. Reserved drafts, unpaid invoices, paid orders and work in progress share the limit of one or two slots.
3. Check unpaid invoices after 48 hours. Before cancelling in the dashboard, confirm the invoice is unpaid and void or expired in PayPal. There is no automatic cancellation. For a completed payment verify the full USD amount in PayPal, then promptly record the transaction reference and fee. The two-business-day deadline runs from confirmation, counting Monday through Friday at the customer's local time. The dashboard uses Vietnam time.
4. Start only after reconciling payment. Follow [the published scope](../pilots/cart-check/site/policies.html) and stop before checkout. Record minutes and private notes. For eligible refunds before delivery, refund the full US$119 through PayPal first, then record the reference and reason.
5. Upload a redacted PDF up to 4 MiB under **Báo cáo**. Preview the latest draft, confirm the recipient and deliver. Test that direct public access fails and only the intended request can obtain a download. Email links work for seven days. Customers can request another at `/track` using their code and email. Each signed download URL grants access for 15 minutes. Keep both link types private.
6. Allow one factual correction within seven calendar days of first delivery. Delete working screenshots manually after that period. Daily maintenance completes delivered orders after seven days, removes report files after 30 days from first delivery (or upload for undelivered files) and prunes eligible unconverted registrations after 90 days. Reconcile outstanding drafts and invoices promptly. Keep transaction records according to accounting and legal obligations.

## Pause and recovery

- Disable paid requests to return to interest only. Disable both switches to close new intake. Leave provider settings in place to handle outstanding payments, delivery, corrections and cleanup.
- Check failed messages in **Lịch sử** and reconcile with Resend. Retry a current failed message within 23 hours of creation. For older or superseded messages issue a fresh access link. Provider acceptance alone does not confirm receipt.
- Before a rollback, reconcile all outstanding invoices and preserve the database, private files, secrets and scheduled cleanup. Restore a compatible release. Check both switches, the public config, owner login, existing tracking links and the next maintenance run before reopening.
