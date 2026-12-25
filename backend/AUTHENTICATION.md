# Authentication and service verification

## Current Windows development update

The approved dependencies are installed in backend/.venv including [fakeredis](https://pypi.org/project/fakeredis/) for local, single-process counters only. See [startup instructions](../README.md). Google OAuth is configured for loopback testing in the approved studenthub project. The launcher reads oauth.bin using Windows DPAPI CurrentUser. Local accounts use %LOCALAPPDATA%\StudyNovaAI\accounts.sqlite3. The standalone SQLite adapter and demo remain independent.

Chrome verified real Google consent, signup, reload persistence, logout and repeat sign-in to the same account. The profile form was left for the account owner. Local pytest passed 45 tests with no skips, plus 19 subtests. TypeScript, frontend smoke and the authenticated Vite build passed. Warnings concern the Starlette test client and JS chunk size. Live PostgreSQL, Redis, SMTP, S3, Gemini and worker integrations remain unverified. Production configuration is separate and Google is disabled by default outside the launcher.

## Earlier baseline and reference material

The package availability and original test counts below describe the pre-install environment.


Google sign-in is implemented in server mode, disabled by default and unverified against Google. No credentials or hosted resources were used. The demo still stores study data in the browser under studynova_ai_state_v1. Local mode still uses backend/study.sqlite3 with one development identity. Neither mode runs OAuth or imports demo records into an account.

## Smallest next check

The three skipped tests need these direct dependencies with their normal transitive dependencies. Each link points to the package index for review.

- [fastapi>=0.121,<1](https://pypi.org/project/fastapi/) for function-scoped request transactions and [httpx>=0.28,<1](https://pypi.org/project/httpx/) for TestClient.
- [SQLAlchemy>=2.0.38,<2.1](https://pypi.org/project/SQLAlchemy/) for an in-memory SQLite engine and [redis>=5.2,<7](https://pypi.org/project/redis/) for the mocked counter client.
- [pydantic with email support >=2.10,<3](https://pypi.org/project/pydantic/) including [email-validator](https://pypi.org/project/email-validator/) for request validation and [argon2-cffi>=23.1](https://pypi.org/project/argon2-cffi/) for password hashes.

With approval and those packages available, run the following from the project root in PowerShell. The HTTP tests substitute the database, mail, Google exchange and Redis. They require no running services, credentials, Docker, pytest or Google SDK. Check for zero skips.

    Set-Location backend
    python -B -m unittest discover -s tests -p test_server.py -v
    python -B -m unittest discover -s tests -v
    Set-Location ..
    node frontend-smoke.mjs
    npm.cmd --offline run typecheck

[Full dependency list and sources](DEPENDENCIES.md) covers the additional runtime components. Package resolution, hashes and compatibility still require review.

## Server setup after separate approval

1. Use a dedicated PostgreSQL database with pgvector and Redis. Run alembic upgrade head from backend on a disposable database first. Revision 0002 adds stable external identities and expiring OAuth flows. Revision 0003 adds pending object deletions and indexes. Both are forward-only. Verify backups before changing any existing database. Readiness checks the tables and Redis. It cannot verify remote providers.
2. Use server-mode Vite or its server build with a same-origin /api/v1 proxy. Set WEB_ORIGIN to the exact public HTTPS origin without a trailing slash. Use COOKIE_SECURE=true. The only plain HTTP development origins permitted for Google configuration are localhost or 127.0.0.1 on port 5173 with COOKIE_SECURE=false. Provider acceptance of a development callback must be tested separately. Keep all secrets out of Vite, synchronized folders, logs and source control.
3. With explicit approval, obtain a Google web application OAuth client and configure consent and permitted test users. Register exactly WEB_ORIGIN followed by /api/v1/auth/google/callback as the redirect URI. The API needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_SIGN_IN_ENABLED=true. Missing values with the flag enabled fail startup. The [Google authentication library with requests support >=2.38,<3](https://pypi.org/project/google-auth/) verifies Google signatures. Review [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) and [web server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) before enabling. Gemini uses separate credentials.
4. Disable access logging for callback query strings at proxies and monitoring agents. Keep Uvicorn access logging off. Never log cookies, authorization codes, reset codes, request bodies or provider responses. Use a TLS SMTP mailbox on port 465 for verification, reset and Google-only deletion confirmation. See [operations](README.md) for variables.
5. Test cancellation, expired state, valid and invalid signatures, account collisions, explicit linking and unlinking, fresh browser sessions and revocation with dedicated test accounts. Test email delivery and account erasure separately. Disabling OAuth can lock out Google-only users. Plan recovery before rollout.

## Security and data flow

The API advertises googleSignIn through health. The browser starts a same-origin POST. Google receives openid and email scopes, a state, a nonce and an S256 PKCE challenge. A five-minute HttpOnly SameSite=Lax cookie scoped to the callback holds the verifier. The server consumes the matching database binding before exchange. Only one pending flow per browser is supported. The server checks the signed ID token, issuer, audience, authorized party, times, nonce, verified email and subject. It stores issuer and subject in PostgreSQL and discards provider tokens. Callback redirects use fixed status fragments.

Matching an email does not link accounts. Sign in with the original password, then use Settings and confirm the password to link a matching Google identity. Session revocation or rotation cancels pending links. A returning subject retains its original account and stored email. Changed email addresses require a separate verified recovery process before relying on the new address. Password changes revoke prior sessions. Unlinking requires a password and revokes other sessions. Google-only users need their original verified inbox to confirm deletion.

Application access and refresh cookies are HttpOnly and SameSite=Strict. The database stores digests. Access expires after 15 minutes and rotation preserves the original 14-day deadline. Email codes expire after 30 minutes. See [API contract](API.md).

## Files and background services

Server uploads require private HTTPS S3 storage, Gemini generation and 768-dimensional embeddings. The database stores extracted text, metadata, chunks and vectors. Objects use owner/document.pdf keys. A worker verifies size and SHA-256 against the upload before parsing and computes embeddings outside the database transaction. Run a worker and one Beat scheduler. Every minute delivery checks for pending deletions, redispatches unclaimed uploads after five minutes and marks jobs running beyond 15 minutes as failed. Hard worker timeout is ten minutes.

Database deletion and the file erasure request commit together. The queue retains owner and document identifiers until the object deletion succeeds. Monitor queue age and worker health. Verify versioned object lifecycle, backup expiry and orphan reconciliation separately. A failed SQL commit after a successful upload can leave a private orphan. An S3 delete marker alone does not erase object versions. Analytics cache entries expire after 30 seconds.

## Local evidence

42 Python tests passed and three optional HTTP tests skipped. Mocks cover Google transport and verification outcomes, PKCE, claims policy, rotation, replay, storage failure, rollback, retry, owner isolation and invalid embedding data. No real signature verification was run. Node rendered 12 views and both Google button states, checked redirect guards, refresh and outage handling, preserved empty demo collections and round-tripped edits through isolated SQLite. TypeScript and demo, server and localdb builds passed with bundle size warnings. These are rendering and mock checks, without a live browser OAuth round trip. PostgreSQL, Alembic, Redis, Celery, SMTP, Google, Gemini, S3 and Docker remain unverified.

