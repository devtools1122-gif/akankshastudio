# Akanksha Studio

A dark, mobile-first wedding photography studio monorepo with a Next.js client, Express API, PostgreSQL/pgvector database, Redis-backed AI worker and folder watcher. The custom admin dashboard is built into this application; it is WordPress-inspired and does not use WordPress.

## Project layout

- `frontend/` — Next.js App Router, React, Tailwind, Framer Motion and dnd-kit.
- `backend-api/` — Express REST API, cookie sessions, booking, gallery, S3 and Google integrations.
- `database/prisma/` — Prisma schema, SQL migrations and development seed.
- `ai-worker/` — FastAPI, Celery, InsightFace, RAW conversion and storage/Drive processing.
- `docker-compose.yml` — PostgreSQL 16/pgvector, Redis 7, API, worker/queue/watcher and frontend.

## Run locally with Docker

1. Copy `.env.example` to `.env`. Replace the database password, both JWT secrets, AI worker shared key and admin password. Keep `.env` out of source control.
2. Configure cloud credentials described below. An S3 bucket and CDN are needed for uploaded galleries to be viewable.
3. Run `docker compose up --build`.
4. Seed the administrator and sample packages/portfolio from another terminal:

   ```sh
   docker compose exec backend-api npm run seed
   ```

5. Open `http://localhost:3000`. Sign in at `/portal` with `ADMIN_EMAIL` and `ADMIN_PASSWORD`; verify-email is required for password sign-in. Seeded admin accounts are marked verified.

The custom `/admin` CRM workspace is separate from the public site and provides an overview, upcoming event and payment alerts, bookings, editable service packages, event galleries, AI automation, integrations, and people/role management. Admins can update an agreed booking total, amount paid, and payment due date; those records appear in the client's private portal. Payment tracking is manual and does not process online payments. Site content and branding changes are saved in PostgreSQL, and the homepage hero image can be uploaded to configured object storage. Event galleries support photo/video uploads and optional public-portfolio featuring.

Only published service packages appear in the inquiry form, with their current deliverables and starting prices. Clients can add custom requests and an optional suggested budget; the studio sees both in the admin booking list. A suggested budget is negotiable and is not a confirmed quote.

The API applies Prisma migrations before serving traffic. PostgreSQL and Redis data persist in named Docker volumes. For a fresh, intentional database rebuild, stop the stack and remove only the named volumes after confirming that their data is disposable.

For production secrets, provider credentials, HTTPS/reverse-proxy setup, privacy checks, and launch steps, follow [PRODUCTION_SETUP.md](./PRODUCTION_SETUP.md). Never commit the private `.env` file or put provider secrets in frontend variables.

## Required external setup

- **AWS S3:** set the bucket, region and credentials. Configure bucket CORS to allow the deployed frontend origin to `PUT` JPEG/PNG/WebP/MP4/RAW objects with the `Content-Type` header. Keep the bucket private and use a CDN origin-access policy; set `CDN_BASE_URL` to the public delivery origin.
- **Google:** configure OAuth client ID/secret, callback URI, a refresh token with Calendar Events and Drive File scopes, and an optional Drive root folder ID. Refresh tokens are refreshed by Google client libraries. Calendar availability is queried live when configured; without it, availability only reflects local bookings and blocks. Keep Drive links restricted unless the studio explicitly chooses public file sharing.
- **Email/SMS/WhatsApp:** configure SMTP for verification and email notifications; Twilio credentials for SMS; and WhatsApp Cloud API credentials (or Twilio WhatsApp sender) for background guest-link delivery.
- **AI hardware:** CPU inference is the default fallback. On a compatible NVIDIA Linux host, install matching host drivers/CUDA/cuDNN, then run `sh ai-worker/scripts/setup_cuda.sh` inside the worker environment. Docker Desktop on macOS generally reports CPU-only inference.

For folder monitoring or bulk RAW ingestion, place files in `uploads/<event-id>/` on the host. Create the event folder in the admin gallery and use **Sync folder**; the watcher and queue share the `uploads/` mount. Browser uploads are presigned to S3 and processed asynchronously.

## Application routes

- `/` — cinematic showreel, curated portfolio and collections.
- `/about`, `/contact` — studio story and inquiry details.
- `/demo` — guest QR walkthrough and clear face-match demo limitations.
- `/book` — live availability and booking inquiry.
- `/portal` — registration, verified sign-in, bookings and notification settings.
- `/verify-email` — email verification.
- `/couple-portal` — event code, marriage date and passcode-protected gallery/favorites.
- `/guest/[eventSlug]` — guest registration, consent-based selfie matching, private WhatsApp link and ZIP download.
- `/admin` — bookings, events, galleries, drag ordering, user roles and worker telemetry.

Guest registration and explicit face-match consent are required before selfie matching. Guest selfies are processed in memory and are not persisted by the API or worker. Event face embeddings are stored as 512-dimensional vectors for gallery matching; obtain appropriate consent and configure a retention/deletion policy for the studio's jurisdiction before production use. When demo mode is enabled, private events can be created without Google Drive; photo uploads and actual face matching still require their integrations and processed event photos.

Couple album choices lock after submission. An administrator can reopen them from the event gallery. New events can include the couple's WhatsApp number; the one-time passcode is sent only after the administrator explicitly chooses **Send passcode via WhatsApp**.

## Useful commands

- `docker compose logs -f backend-api ai-worker ai-queue`
- `docker compose exec backend-api npm run seed`
- `docker compose exec backend-api npx prisma migrate status --schema ../database/prisma/schema.prisma`
- Frontend checks: `cd frontend && npm run typecheck`
- API checks: `cd backend-api && npm run build`

Set public frontend URLs at build time through `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SITE_URL`; the Compose file passes them as Docker build arguments.