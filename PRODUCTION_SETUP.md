# Akanksha Studio production setup

Use this single checklist to prepare the app for a real deployment. It lists the configuration and provider credentials the app needs; it intentionally contains **no live keys or passwords**. Create real secrets in your hosting provider's secret manager or in a private, untracked `.env` file. Never commit `.env`, paste credentials into chat, or put private values in `NEXT_PUBLIC_*`.

## 1. Set the deployment URLs and secrets

Start from the repository's `.env.example`, then set the production values below. Use HTTPS for the public site and API. If both services share one domain, route `/api/*` to the API through your reverse proxy.

| Variables | Production value / purpose |
| --- | --- |
| `NODE_ENV` | `production` |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Unique database name/user and a long random password (for example, generate a URL-safe value with `openssl rand -hex 32`). Compose builds the internal `DATABASE_URL` from these values. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Two different random secrets, each at least 32 characters. Example generation: `openssl rand -base64 48` twice. |
| `AI_WORKER_API_KEY` | One random shared key (at least 24 characters) used by the API and AI worker. Generate it separately from the JWT secrets. |
| `FRONTEND_ORIGIN` | Exact public HTTPS origin, for example `https://studio.example.com` (no trailing slash). |
| `NEXT_PUBLIC_SITE_URL` | Exact public HTTPS site URL used for links and metadata. |
| `NEXT_PUBLIC_API_URL` | Public API origin, or the site origin when the reverse proxy routes `/api` to the API. This value is public, not a secret. |
| `COOKIE_SECURE` | `true` in production; requires HTTPS. |
| `API_PORT`, `AI_WORKER_URL`, `REDIS_URL`, `MEDIA_WATCH_DIR` | Keep service-to-service addresses internal to the Compose network. Do not publish Redis or PostgreSQL to the internet. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | A real studio administrator mailbox and a unique password. Never use the example/default password. |
| `STUDIO_TIMEZONE` | The IANA timezone for the studio, such as `Asia/Kolkata`. |
| `NEXT_TELEMETRY_DISABLED` | Optional; set to `1` to disable Next.js telemetry. |

Use the Compose configuration's internal service networking for PostgreSQL, Redis, and the worker. If you deploy services separately, set `DATABASE_URL`, `REDIS_URL`, and `AI_WORKER_URL` to private, reachable service addresses and require TLS/authentication where supported.

## 2. Provider credentials and setup

Configure only the services you intend to use. The admin dashboard reports integration readiness without exposing secret values.

### Media storage (required for real uploads and galleries)

- `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
- Optional: `S3_ENDPOINT` for S3-compatible storage and `CDN_BASE_URL` for the public media delivery origin.
- Use a private bucket and a least-privilege service account limited to the required bucket operations. Do not make the entire bucket public.
- Configure bucket CORS for the exact production frontend origin and the application's browser upload method/headers. Configure CDN origin access separately; confirm private galleries cannot be fetched without their intended access link.

### Google Calendar and Drive

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_REFRESH_TOKEN`
- Optional: `GOOGLE_DRIVE_ROOT_FOLDER_ID`; keep `GOOGLE_DRIVE_LINK_VISIBILITY=restricted` unless public sharing has been explicitly approved.
- Register the exact HTTPS callback URL in Google Cloud, enable the required Calendar and Drive APIs, and authorize only the required scopes. Protect and rotate the refresh token.

### Email, SMS, and WhatsApp

- Email: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`
- SMS: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`
- WhatsApp Cloud API: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` (and `TWILIO_WHATSAPP_FROM` only if using the supported Twilio flow).
- Verify sender identities, delivery domains, and provider webhooks/status in each provider console. Obtain recipient consent and follow provider rules for WhatsApp templates and messaging windows. The app's couple invitation button sends the private passcode only after an administrator explicitly chooses to send it.

### Face search and privacy

- The API and AI worker must use the same `AI_WORKER_API_KEY`; the worker also needs access to the configured database and object storage.
- Face matching is available only after event photos have been uploaded and processed. Demo portfolio photos do not contain real face vectors and must not be presented as real match results.
- Before enabling face search for clients, obtain appropriate consent, publish a privacy notice and retention/deletion policy, restrict staff access, and confirm local biometric-data requirements. Guest selfies are processed for the match request and are not intentionally stored by the app.

## 3. Launch checklist

1. Store secrets outside source control. Review the deployment's secret-injection mechanism and make sure build logs do not print secret values.
2. Set DNS and HTTPS, then configure the reverse proxy/firewall. Expose only the public web entry point; keep database, Redis, and worker services private.
3. Configure storage CORS/CDN, Google callbacks, SMTP, and messaging-provider callbacks for the final domain.
4. Start the stack with `docker compose up -d --build`. The API applies Prisma migrations before serving. Check `docker compose ps` and `docker compose logs backend-api frontend`.
5. Seed the administrator once with `docker compose exec backend-api npm run seed`, then sign in at `/portal`. Change any temporary credentials and verify administrator access at `/admin`.
6. In **Admin → Site & branding**, add the public contact email, full studio address, map link, social/reels links, and approved couple feedback. Add only client quotes you have permission to publish.
7. Test a booking, a private event, upload/processing, couple album submission/reopen, guest registration/consent, and notification delivery with non-client test accounts.
8. Turn **Demo mode** off in **Admin → Site & branding** before launch. The `/demo` route remains a testing guide; remove or restrict its navigation/link if it is not appropriate for your public site.
9. Configure encrypted database/media backups and test restoration. Establish log monitoring, incident response, access reviews, and a retention schedule before inviting clients.

## 4. Release-specific notes

- The site footer map is generated from the saved studio address and does not require a Google Maps API key; the map link can be overridden in admin settings.
- Public testimonials are hidden until verified feedback is entered in admin settings. Each line uses `exact approved quote | couple names | celebration`.
- Uploaded event videos appear in the homepage films section when the admin features them in the public portfolio. Replace sample portfolio/hero media with studio-owned or properly licensed assets before production.
- The default admin account is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD`; keep both values private and rotate the password after handoff.
