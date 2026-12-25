# Dependency approval list

## Current Windows development update

The approved dependencies are installed in backend/.venv including [fakeredis](https://pypi.org/project/fakeredis/) for local, single-process counters only. See [startup instructions](../README.md). Google OAuth is configured for loopback testing in the approved studenthub project. The launcher reads oauth.bin using Windows DPAPI CurrentUser. Local accounts use %LOCALAPPDATA%\StudyNovaAI\accounts.sqlite3. The standalone SQLite adapter and demo remain independent.

Chrome verified real Google consent, signup, reload persistence, logout and repeat sign-in to the same account. The profile form was left for the account owner. Local pytest passed 45 tests with no skips, plus 19 subtests. TypeScript, frontend smoke and the authenticated Vite build passed. Warnings concern the Starlette test client and JS chunk size. Live PostgreSQL, Redis, SMTP, S3, Gemini and worker integrations remain unverified. Production configuration is separate and Google is disabled by default outside the launcher.

## Earlier baseline and reference material

The package availability and original test counts below describe the pre-install environment.


No installation, registry query, image pull, signup or hosted service was performed. Sources are references for review. The ranges are proposed direct requirements. Compatibility, latest releases, transitive dependencies, package hashes and model availability have not been resolved online.

## Missing direct Python dependencies

The following names and constraints correspond to requirements.txt. The source for each is the Python Package Index.

| Requirement | Source | Purpose |
|---|---|---|
| `fastapi>=0.121,<1` | [PyPI](https://pypi.org/project/fastapi/) | Versioned HTTP API, dependency injection and OpenAPI |
| `uvicorn>=0.34,<1` | [PyPI](https://pypi.org/project/uvicorn/) | ASGI application server |
| `SQLAlchemy>=2.0.38,<2.1` | [PyPI](https://pypi.org/project/SQLAlchemy/) | PostgreSQL connections, bound SQL and transactions |
| `alembic>=1.14,<2` | [PyPI](https://pypi.org/project/alembic/) | Database migrations |
| `psycopg[binary]>=3.2,<4` | [PyPI](https://pypi.org/project/psycopg/) | PostgreSQL driver and binary runtime |
| `pydantic[email]>=2.10,<3` | [PyPI](https://pypi.org/project/pydantic/) | Request, email and generated-output validation. The email extra includes [email-validator](https://pypi.org/project/email-validator/) |
| `argon2-cffi>=23.1` | [PyPI](https://pypi.org/project/argon2-cffi/) | Argon2id password hashing and verification |
| `redis>=5.2,<7` | [PyPI](https://pypi.org/project/redis/) | Python client for quotas, caching and Celery transport |
| `celery>=5.4,<6` | [PyPI](https://pypi.org/project/celery/) | Background processing and scheduled jobs |
| `google-auth[requests]>=2.38,<3` | [PyPI](https://pypi.org/project/google-auth/) | Google ID token signature verification and [Requests](https://pypi.org/project/requests/) certificate transport |
| `google-genai>=1.30,<2` | [PyPI](https://pypi.org/project/google-genai/) | Google SDK for generation, streaming and embeddings |
| `boto3>=1.36,<2` | [PyPI](https://pypi.org/project/boto3/) | S3-compatible storage client |
| `pytest>=8,<10` | [PyPI](https://pypi.org/project/pytest/) | Additional test runner for CI |
| `httpx>=0.28,<1` | [PyPI](https://pypi.org/project/httpx/) | FastAPI TestClient and Google code exchange |
| `tzdata>=2025.1` | [PyPI](https://pypi.org/project/tzdata/) | IANA timezone data on Windows |

PyMuPDF is already present as pymupdf 2.3. It passed local extraction tests. Review the [PyMuPDF distribution](https://pypi.org/project/PyMuPDF/) and licensing before deployment. Python 3.12, sqlite3, Node, npm, Vite, TypeScript and the existing frontend dependencies are present.

## Infrastructure and optional tools

- docker, psql and redis-server were unavailable on PATH. For Compose review [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/), [python:3.12-slim](https://hub.docker.com/_/python), [pgvector/pgvector:pg16](https://hub.docker.com/r/pgvector/pgvector) and [redis:7-alpine](https://hub.docker.com/_/redis). The SQL vector extension is used directly. There is no separate Python vector dependency.
- Native alternatives include [PostgreSQL](https://www.postgresql.org/download/), [pgvector](https://github.com/pgvector/pgvector) and [Redis](https://redis.io/downloads/).
- [TanStack React Query v5](https://www.npmjs.com/package/@tanstack/react-query) is absent. The client uses fetch and existing Zustand. It does not require an additional npm package. Optional lint tools [ESLint](https://www.npmjs.com/package/eslint) and [Ruff](https://pypi.org/project/ruff/) are absent.
- Authenticated mode needs an SMTP service supporting TLS on port 465. Cloud PDF processing requires a private S3-compatible bucket. AI requires [Gemini](https://ai.google.dev/gemini-api/docs) access plus verified generation and 768-dimensional embedding model identifiers. None are configured or provisioned.

## Services and credentials are separate from package installation

| Component | Provisioning or configuration still needed |
|---|---|
| Database | PostgreSQL 16 with [pgvector](https://github.com/pgvector/pgvector). Supply DATABASE_URL, and POSTGRES_PASSWORD for Compose. Use separate migration and runtime roles in production. |
| Cache and broker | [Redis](https://redis.io/downloads/) server and REDIS_URL. Production needs restricted access, authentication and transport protection. |
| Email | Provider of choice with authenticated SMTP over TLS on port 465. Supply SMTP_HOST, SMTP_USER, SMTP_PASSWORD and MAIL_FROM. [Python SMTP interface](https://docs.python.org/3/library/smtplib.html). |
| Documents | Private [S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html) or compatible bucket with S3_BUCKET, S3_ENDPOINT, AWS_DEFAULT_REGION and limited workload identity or AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY. |
| AI | [Gemini API](https://ai.google.dev/gemini-api/docs), GEMINI_API_KEY, GEMINI_MODEL and GEMINI_EMBED_MODEL. Verify model access, structured output and 768-dimensional embeddings before enabling. No key or model was tested. |
| Web | Private origin for testing. Public service would need HTTPS, a reverse proxy, exact WEB_ORIGIN and COOKIE_SECURE=true. No credential is needed for the isolated loopback adapter. |

Docker Compose is an alternative to installing database and cache daemons directly. The [Compose plugin](https://docs.docker.com/compose/install/) runs the topology. Python image runs API, migration and worker processes. Native psql, pg_dump, pg_restore and createdb are PostgreSQL client tools for inspection and restore drills. No external service is needed for mocked tests once their Python dependencies are present.
