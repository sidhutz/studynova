# Phase record

## Current Windows development update

The approved dependencies are installed in backend/.venv including [fakeredis](https://pypi.org/project/fakeredis/) for local, single-process counters only. See [startup instructions](../README.md). Google OAuth is configured for loopback testing in the approved studenthub project. The launcher reads oauth.bin using Windows DPAPI CurrentUser. Local accounts use %LOCALAPPDATA%\StudyNovaAI\accounts.sqlite3. The standalone SQLite adapter and demo remain independent.

Chrome verified real Google consent, signup, reload persistence, logout and repeat sign-in to the same account. The profile form was left for the account owner. The earlier local pytest run passed 45 tests with no skips, plus 19 subtests. TypeScript, frontend smoke and the authenticated Vite build passed. Warnings concern the Starlette test client and JS chunk size. Live PostgreSQL, Redis, SMTP, S3, Gemini and worker integrations remain unverified. Production configuration is separate and Google is disabled by default outside the launcher.

## Earlier baseline and reference material

The package availability and original test counts below describe the pre-install environment.


See [current authentication checks](AUTHENTICATION.md) and [earlier local end-to-end results](END_TO_END.md) for restart verification and storage paths.

| Phase | Implemented and checked | Remaining |
|---|---|---|
| 1 | Verified location, inspected React types, built integration map, portable tables, development seed and authentication routes. SQLite initialization passed after correcting DDL ordering. | PostgreSQL migration and authentication integration need their dependencies. |
| 2 | Tested text extraction on generated PDFs, page search, owner isolation and simulated provider failures. Added Gemini SDK adapter, structured generation, SSE, S3, pgvector and Celery code. | Model availability, live streaming, retrieval quality, billing limits, worker isolation and object lifecycle unverified. |
| 3 | Tested revisions, study sessions, quizzes, short answers, scheduling and invalid map parents. | Full history pagination, multiple maps, richer calendar recurrence, conflict merge and durable offline retry. |
| 4 | Rendered 12 views against an empty database. Round-tripped actual Zustand edits and verified Vite proxy GET/PUT and denial of private file access. | Local browser checks recorded in READINESS.md. No complete accessibility audit. Reminder rules and local HTTP read persistence passed. Celery delivery is untested. |
| 5 | TypeScript, three offline Vite builds and Python syntax checks passed. 42 unittest tests passed, 3 skipped. Manifest YAML parsed. | Lint tools, pytest, Docker, service integration, migrations, deployment and load/security review unavailable. |

The three skipped tests cover a mocked Google callback, registration, mail verification, login, rotation, logout, role checks and rate/origin enforcement on the FastAPI adapter. The loopback API has separate origin tests. Build warnings flag JS chunks over 500 kB. Connected build checks found no sample answer explanation from the demo bank.

## Limitations before any production use

- The development server has one local identity, synchronous PDF parsing and no authentication. Use only test files. The shared workspace snapshot can grow large. Most lists lack server pagination and notes use whole-workspace revision checks. Failed saves require manual recovery. Demo data is not migrated.
- Google sign-in is implemented and disabled pending configuration and integration tests. The admin console and verified session-management UI remain outstanding. Review enumeration resistance, new reauthentication check for deletion, refresh races, session revocation and audit coverage before exposing it. Only use HTTPS outside private development.
- The student tutor uses system instructions and structured outputs. These controls require adversarial evaluation. Retrieved excerpts identify actual pages but do not establish that every generated claim is supported. Summaries use page groups, without chapter detection or OCR. Local search is lexical. Provider quotas count requests and PDF jobs. Token records omit some worker and embedding calls.
- The deletion queue, delayed upload dispatch and worker timeout recovery require PostgreSQL and Celery testing. Failed upload commits may leave orphan files. Run isolated PDF scanning and parser workers, implement retention across backups and logs, and test account erasure. Note version cleanup is scheduled for 30 days in server mode.
- The database uses SQLAlchemy Core with SQL statements and serialized entity fields. It needs migration review, further normalization, efficient bulk loading, retention policy review and PostgreSQL integration tests. Daily reminder timing and daylight-saving transitions need evaluation. Progress targets use the existing subject catalog. Recorded focus durations are client-reported.
- Frontend data access uses the installed Zustand and fetch. TanStack Query is absent. There is one map, default AI card destination, and limited history/notification controls. Voice and general feedback delivery are unavailable in connected modes. The dashboard is refreshed on load and selected actions.
- The dependency constraints are provisional. Resolve and lock after approval. No hosted deployment or credential creation was performed.

## Local PDF verification

55 pytest tests and 19 subtests passed. TypeScript, SSR smoke and localdb, server and demo builds passed. The isolated browser fixture used a synthetic two-page PDF. It exercised warmup, a 3/3 quiz, linked notes, six cards retained on reload, planner and map persistence. Follow-up keyword selection, page coverage and saved prompt compatibility were tested in pytest. The local authenticated proxy reported ready. No live account or cloud integration test was repeated for this change.
