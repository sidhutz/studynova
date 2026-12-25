# StudyNova local end-to-end verification

This report predates [Google sign-in and the service changes](AUTHENTICATION.md). Its browser results apply to the earlier build.

## Historical identity checks

Google sign-in was absent in that revision. The React authentication form offers login, registration, verification, forgotten password and reset. The server has email/password routes, refresh and logout. No Google identity button, OAuth redirect or callback, ID-token verification or Google identity mapping was found. The only Google implementation is google-genai for Gemini. No project .env or Google OAuth client settings were found in the checked project and process environment. No secret values were read.

A server-mode build was shown a loopback-only test fixture that returned server health and HTTP 401. That verified the sign-in screen and its choices only. No credentials were entered, and no real login was exercised. The local SQLite adapter deliberately has no login. Its Student profile is a local record.

For Google login, implement and review a supported Google Identity Services or OpenID Connect flow, verify identity on the backend, bind the stable issuer and subject to a user with explicit account linking, then issue the existing application session. After separate authorization, configure an OAuth client and consent, register the exact test origin and callback as required by the chosen flow, and test with a dedicated account. A Gemini key cannot sign in a user. See [Google Identity](https://developers.google.com/identity/gsi/web/guides/overview) and [OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect). These are reference links, not online verification.

## Storage boundaries

| Mode | Persistence and lifetime |
|---|---|
| Default npm run dev or default build | Browser localStorage, key studynova_ai_state_v1, for that scheme, hostname, port and browser profile. Demo theme, conversations, documents, notes, cards, tasks, quiz history, nodes and profile are serialized. Demo decks and catalog use built-in defaults. Data does not automatically import into SQLite. |
| npm run dev:local with python -B backend/local.py | This checkout resolves the default database to backend\study.sqlite3. The file is created on the first workspace request. The browser sends same-origin requests through port 5174 to port 8000. All local clients share owner local. The volume is a normal SQLite file with no application encryption. OneDrive may sync it. |
| Isolated test | .build-check/e2e-run/test.sqlite3 under the project root. Port 5185 served the compiled frontend and the actual local HTTP handler with a test host, origin and database override. Port 5186 was a separate demo browser origin and 5187 a sign-in screen fixture. The existing workspace database and normal demo origin were excluded from writes. |
| Intended authenticated setup | DATABASE_URL selects PostgreSQL. Compose maps the logical named volume data to /var/lib/postgresql/data in the db container. Its actual host location depends on Docker and was not verified. Rows store owner IDs, indexes, serialized entity data and pgvector embeddings. Original PDFs belong in S3_BUCKET at {owner}/{document-id}.pdf. Local mode stores extracted text, metadata and chunks without the original PDF binary. |
| Temporary state | In authenticated mode only, HttpOnly cookies hold access and refresh credentials under /api/v1. PostgreSQL stores session and email challenge digests. Redis serves counters, 30-second analytics cache and the Celery broker. Redis has no explicit named volume in compose.yaml. UI selection, unfinished quiz responses, ticking timers and the Documents question pane are transient. Completed study sessions and graded attempts persist. |

## Observed results

- Browser saves included a synthetic profile and preferences, a pinned note, its revisions, a weekly assignment, a mind map with a child, a flashcard review, a tutor prompt, a quiz and a generated two-page PDF. Keyword search returned the matching second page. Local tutor reported its disabled provider and saved no generated reply.
- Saved a demo-only note and reloaded. It remained on the demo origin and did not appear in the SQLite workspace. A separate frontend test checked that saved empty lists stay empty.
- Posted two synthetic study sessions totaling 130 minutes through the local API. Progress showed 2.2 hours, a one-day streak and one daily goal notification. Its read status survived reload.
- Stopped process 26880 and restarted the isolated test backend as process 17836 against the same file. The serialized workspace, export and selected table counts produced the same SHA-256 before and after the restart, c5b51240a5e7cbf5843d2fbbd947aad14355c0191af4c6b80d97732f0031efb4. This compares logical records at the restart checkpoint, not database file bytes. Additional tests changed the fixture afterwards. SQLite integrity_check returned ok and foreign_key_check returned no violations.
- Reloaded the browser and checked the profile, note text, PDF, assignment, quiz review, card queue, map, chat and analytics. An intentionally stale second tab displayed a conflict and recovery export option. The first tab's committed edit survived reload. The recovery download was not exercised.
- One quiz scored 1/3. A second timed quiz auto-submitted at 60 seconds and scored 1/1. Weighted progress showed 50%. Late submissions and repeat grading were rejected in automated tests.
- The disk-backed Python tests exercise commit, rollback, revision conflict, ownership-independent disk reopening, PDF extraction and removal of a synthetic fixture, attempt history, export exclusions and disabled AI. Run python -B -m unittest discover -s tests -v from backend. Test databases are temporary and isolated.

## Final checks and fixes

- With a one-minute test profile, the focus timer completed, restarted at a full minute and paused at 00:59. A read-only database check found exactly three session durations, 120 and 10 from the API setup and one minute from the browser. No extra completion was recorded. Previously, starting from zero could record another complete session on the next tick. The timer now records completion outside the React state updater and uses elapsed wall time. Navigating away from Planner still abandons an incomplete session.
- Corrected the demo fallback for saved empty lists, the pinned-note shortcut, invalid goal and field-length handling, duplicate expiry UI state, stale exports and reselecting a PDF. An invalid goal of 99 reverted to the saved two-hour value in the browser. The expired-quiz recovery path was checked at the API level, not forced in the UI. Repeated file selection, export blocking and pinned shortcut selection were type-checked but not separately browser-tested.
- Final verification comprised 22 passing Python tests and two skips for the missing authenticated stack. TypeScript, 12 view renders, the frontend-to-SQLite test, empty demo collection checks and all three Vite builds passed. Bundle size warnings remain. The isolated test servers were stopped. The ordinary local API and Vite processes were left alone.

## Limits

No hosted identity, actual FastAPI login, SMTP, PostgreSQL, Redis, Celery, S3, Gemini, container build, deployment or external service was exercised. See [missing dependencies and services](DEPENDENCIES.md). Browser smoke testing used built assets on loopback and cannot establish production readiness. The Vite development proxy has a separate test. Browser downloads, recovery import, long-running concurrency, real provider safeguards, separate authenticated accounts, backup restoration and full mobile/accessibility coverage remain outside this verification.
