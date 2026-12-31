# Cart Check owner access and delivery providers

Use a dedicated Supabase project. The server recognizes a single Auth user by UUID. The production site defaults to closed. Registering a factor has no effect on order acceptance.

## Owner and authenticator

1. Disable public signups in Supabase Auth. Enable email and password sign-in, TOTP enrollment and TOTP verification. From the Supabase dashboard create the confirmed owner account with a unique password. Copy its Auth user UUID to `CART_ADMIN_UID`.
2. On the owner's trusted machine install the project's locked dependencies using Node.js 22 or newer and `npm ci`. Create a local, ignored `.env.local` in the repository root, readable only by the owner. Set `SUPABASE_URL` to the HTTPS project origin, `SUPABASE_ANON_KEY` to the project's publishable or legacy anon key and `CART_ADMIN_UID` to the UUID above. These three values suffice for enrollment. Keep the password and authenticator secret out of all files, chat and hosting environment variables.
3. Run the command below in a private interactive terminal with screen sharing, recording and session logging off. Verify the displayed project origin before typing credentials. Input is hidden. The command will only attempt enrollment when the designated user has no verified factor.

```sh
node --env-file=.env.local --import tsx lib/cart-check/provider-enroll.ts
```

4. Enter the displayed setup key directly into a trusted authenticator as a time-based code. Enter its six digits at the prompt. After verification, close the terminal and clear any saved scrollback. Secure the authenticator backup and the Supabase dashboard owner's recovery information separately.
5. Configure those three environment values on the **production server** and use a fresh code to sign into `/admin`. All admin requests require a live verified Supabase session at level `aal2` and a verified TOTP factor. The server discards refresh tokens and caps access at one hour. Sign in again when the session expires. Verify that password alone cannot open the dashboard.

If setup fails, inspect the user's factor list in the Supabase dashboard before retrying. A verified factor stops further enrollment by the CLI. For lost devices, verify ownership through the project administrator, revoke owner sessions, remove the lost factor through Supabase administration and enroll again. Keep the dashboard login protected with its own MFA.

## Private reports

- Run the repository migrations in order on the intended Supabase project. The storage migration creates a dedicated private `cart-reports` bucket. If a bucket already exists under that name, inspect its ownership and policies before continuing.
- Set `SUPABASE_SERVICE_ROLE_KEY` in the server's secret store to the project's secret key or legacy service role key. This key bypasses row-level security. Never expose it as a public environment variable.
- The server accepts PDF files up to 4 MiB and creates a distinct object for each report version. Storage policies deny direct access by anonymous visitors and authenticated browser clients. Test with a synthetic PDF and confirm that the public URL fails, the authorized link works and an expired or deleted report is inaccessible. A signed Storage URL grants access for up to 15 minutes to anyone who has it. Avoid logging or forwarding these URLs.

## Transactional mail

Verify a sending domain with Resend. Disable link tracking for private customer links. Configure `RESEND_API_KEY` with sending permission for that domain, `CART_MAIL_FROM` as a plain address on that domain, and `CART_CONTACT_EMAIL` as a monitored reply address approved for publication. Each logical message uses its outbox UUID as the Resend idempotency key. Reuse the same content and key on retry. Resend deduplicates matching keys for 24 hours. Check its delivery log before retrying an ambiguous older message. A successful API request records provider acceptance. Confirm actual inbox delivery separately using an owner-controlled test mailbox.

Keep provider secrets out of previews, code, screenshots and logs. Use separate test projects for integration checks.
