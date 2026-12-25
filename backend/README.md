# Backend operations

## Current Windows development update

The approved dependencies are installed in backend/.venv including [fakeredis](https://pypi.org/project/fakeredis/) for local, single-process counters only. See [startup instructions](../README.md). Google OAuth is configured for loopback testing in the approved studenthub project. The launcher reads oauth.bin using Windows DPAPI CurrentUser. Local accounts use %LOCALAPPDATA%\StudyNovaAI\accounts.sqlite3. The standalone SQLite adapter and demo remain independent.

Chrome verified real Google consent, signup, reload persistence, logout and repeat sign-in to the same account. The profile form was left for the account owner. Local pytest passed 45 tests with no skips, plus 19 subtests. TypeScript, frontend smoke and the authenticated Vite build passed. Warnings concern the Starlette test client and JS chunk size. Live PostgreSQL, Redis, SMTP, S3, Gemini and worker integrations remain unverified. Production configuration is separate and Google is disabled by default outside the launcher.

## Earlier baseline and reference material

The package availability and original test counts below describe the pre-install environment.


[Google sign-in, migrations and offline verification](AUTHENTICATION.md). The Windows development launcher enables Google for the local test audience.

## Architecture

One application shares an owner-scoped repository and domain services between a loopback SQLite adapter and a FastAPI service. The server uses SQLAlchemy 2 connections with bound SQL, PostgreSQL, Alembic, Redis counters and short-lived analytics cache, Celery workers, private S3 storage, PyMuPDF and Google Gen AI. The local adapter runs synchronously and never imports cloud adapters. For local startup see [the root README](../README.md).

The schema in app/database/schema.py has relational parent keys and JSON text per entity to preserve the existing camelCase payloads. Users own profiles, preferences, subjects, folders, notes and revisions, conversations and ordered messages, documents and page chunks, quizzes and questions, attempts and answers, decks, cards and reviews, weekly tasks, sessions, goals, map nodes, alerts, usage records and audit events. PostgreSQL adds 768-dimensional embeddings. Composite owner and ID keys protect parent links. Public IDs include UUID strings and frontend identifiers. Authentication sessions and expiring email challenges store digests. This is a hybrid schema. It has no full ORM model layer or row-level security policies.

Autosave uses a workspace revision. A stale write returns 409 and the browser stops saving. Use Export unsaved edits before reloading. This is a manual recovery copy with no automatic import. Study timestamps use the browser zone captured on save, with a numeric offset fallback when zone data is unavailable and UTC before first save. The SM-2 variant maps ratings 1–4 to qualities 1, 3, 4 and 5. A lapse resets repetitions and schedules tomorrow. Successful intervals start at one and six days then multiply by ease, with ease floored at 1.3. Short quiz answers ignore case and whitespace. Timed quizzes allow 60 seconds per question and five seconds of submission grace.

## Authenticated stack after dependency approval

These are future commands. Do not run until dependency downloads and any necessary services have been approved. From the project root prepare backend/.env based on .env.example without overwriting an existing file. Keep secrets outside source control and synchronized folders. The sample contains no usable secrets.

- Set DATABASE_URL to a postgresql+psycopg connection URL. Compose uses host db, database studynova and user studynova. Supply POSTGRES_PASSWORD consistently and URL-encode it in the URL. Use separate least-privilege application and migration identities before deployment.
- Set REDIS_URL, WEB_ORIGIN with no trailing slash, and COOKIE_SECURE=true for HTTPS. Plain HTTP development on 127.0.0.1 requires COOKIE_SECURE=false only on a private machine.
- Set SMTP_HOST, SMTP_USER, SMTP_PASSWORD and MAIL_FROM for verification and recovery.
- Set GEMINI_API_KEY, GEMINI_MODEL and GEMINI_EMBED_MODEL on the server only. Verify model availability and structured output support against the provider before enabling. No model or key is assumed. Embedding model changes require reindexing.
- Supply S3_ENDPOINT, S3_BUCKET, AWS_DEFAULT_REGION and a limited workload identity or AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY. Require private access, TLS, encryption, lifecycle rules and a separate backup policy. WORKER_CONCURRENCY defaults to two.

Compose from the project root

    docker compose --env-file backend/.env config --quiet
    docker compose --env-file backend/.env up --build
    npm.cmd run dev:server

Compose starts PostgreSQL with pgvector, Redis, a migration job, API, worker and scheduler. SMTP, Gemini and object storage are separate configurations. Run only one beat scheduler. Avoid publishing database and Redis ports. Use a dedicated isolated worker with memory and CPU limits for PDFs.

For a separately provisioned environment, run from backend with exported variables. The native commands do not auto-load .env. Use a Linux worker for Celery.

    python -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    .\.venv\Scripts\python.exe -m alembic upgrade head
    .\.venv\Scripts\python.exe -m pytest -q
    .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log

    celery -A app.workers.jobs:queue worker --concurrency=2
    celery -A app.workers.jobs:queue beat

Swagger is at /docs and the OpenAPI schema at /openapi.json on the API host. Keep docs internal. Use the same-origin application for writes. See [API.md](API.md) for required headers and payloads. Supply the exact allowed Origin through an HTTPS reverse proxy, enforce the upload limit there, disable buffering of SSE, and avoid logging request bodies, cookies or filenames. Static frontend hosting should serve a server-mode build. Readiness checks PostgreSQL and Redis only.

## Backups

Use PostgreSQL client tools with an authorized backup identity. With connection defaults supplied through standard PG environment variables, run the following against the source and then a fresh restore database. Keep backups encrypted outside the project. Never overwrite a live database.

    pg_dump --format=custom --file=study.dump
    pg_restore --list study.dump
    createdb study_restore_check
    pg_restore --exit-on-error --no-owner --dbname=study_restore_check study.dump

Ensure the vector extension is available on the restore host. Verify counts, account isolation and document references against the separately backed up object store. Revoke restored sessions before accepting traffic. Initial migration is forward only. Make future revisions separate from the initial schema.

## Troubleshooting

- If 5173 is occupied, keep using 5174 for local SQLite. Match the hostname exactly. A 403 may indicate Origin or header mismatch.
- If 8000 is occupied, check which API is running. Do not run both at once. A mode mismatch blocks hydration.
- An empty PDF or scan requires OCR outside this app. The maximum file size is 8 MiB and limits also apply to pages, characters and chunks. A queued document needs a healthy worker. Check storage permissions, model settings and queue connectivity.
- A 503 on local chat is intentional. The demo is isolated and cannot substitute for a provider.
- See [STATUS.md](STATUS.md) for the verification boundary and outstanding engineering work.

## In-app reminders

Settings refreshes the reminder list each minute while visible. It shows ten alerts initially. Users can show older reminders and mark up to 50 displayed unread alerts at once. Local SQLite mode evaluates reminders when the list is requested. It does not run a background process while the app is closed. Server mode uses Celery Beat every 15 minutes.

Task alerts cover the next 15 minutes and catch up for less than 15 minutes after the scheduled start. Weekly completion applies to the corresponding occurrence. Flashcard reminders start at 08:00 local time, once per day when cards are due. Both respect notification preferences. Tests cover local offset fallback, midnight, weekly reset, overlapping checks and read status across a loopback HTTP restart. Real worker timing and daylight saving transitions remain unverified.
