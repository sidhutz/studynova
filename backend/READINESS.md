# StudyNova local verification and release review

This records the earlier review. See [subsequent end-to-end verification](END_TO_END.md) for the updated test counts, browser PDF test, and full restart checks.

**Release assessment** — suitable for local development with sample material. Keep public deployment blocked pending the service checks and safeguards below.

## Observed locally

A real in-app browser connected through Vite on 127.0.0.1:5174 to the Python adapter on 127.0.0.1:8000. Browser writes used an isolated .build-check/smoke.sqlite3 file. After testing, the normal API was started and its proxied health check returned local mode. The normal database had not been created at that point.

| Workflow | Observed result |
|---|---|
| Desktop and mobile | Inspected the desktop dashboard and narrow 375 × 740 views in dark mode, including navigation, notes, documents, tutor, planner, flashcards, quiz and progress. No errors or warnings were returned by the browser log checks. |
| Notes | Created a note, edited and previewed Markdown, reloaded and verified the saved text and dark theme. Created a second note on mobile, switched back and restored a prior revision into a separate copy. The copy persisted after reload. |
| Quiz | Submitted a timed quiz with two correct answers and one omitted. Saw 2/3 and 67% in Progress. Reopened the graded attempt after reload with its skipped answer, explanations and duration intact. |
| Planner and cards | Added a task and observed it in the schedule and dashboard count. Created a card, revealed the answer and rated it Good. On reload, one card remained and Study now was disabled because none was due. |
| Visual defects corrected | Restored mobile note selection and creation, added mobile conversation selection, replaced the empty PDF reader with an upload prompt, and corrected dark native form contrast. Verified those changes visually. |
| Automated checks | 18 unittest cases passed and two FastAPI cases skipped. Python syntax parsing passed. TypeScript, 12 React view renders, Zustand to SQLite round trip and demo, localdb and server Vite builds passed. Checked absence of a demo answer explanation in connected bundles. Vite warns about 709–714 kB JS bundles before gzip. |

Final interval previews, weighting of unequal quiz sizes and refresh of quiz analytics were changed after browser testing. Helper calculations were exercised by the Node smoke test and Python tests. The browser workflow used an earlier build for these particular details. PDF extraction and retrieval used generated in-memory PDFs in automated tests. No browser file upload, personal files, credential actions or provider traffic were used. Browser coverage does not constitute a full responsive, accessibility or security audit.

## Defensive review

| Area | Implemented in this pass | Verification boundary |
|---|---|---|
| Identity | Restricted insecure cookies to the loopback development origin, checked account binding on refresh and logout, filtered expired sessions and added revocation controls. Account deletion requires a password check and has a separate throttle. | Offline policy tests passed. Cookie delivery, rotation, revocation, reauthentication and session UI still need integration tests. |
| Request isolation | Disabled Vite cross-origin resource sharing. Shared the exact origin and custom header check between the adapters. Added frame denial to API responses and suppressed SQL parameter values in engine errors. | Loopback requests and policy tests passed. Apply CSP and framing rules to the frontend at the hosting layer. Inspect production logs before launch. |
| Data integrity | Version and attempt reads use the signed-in owner. Quizzes can be reviewed only after grading. Rejected duplicate message IDs within snapshots. Added recovery export when autosave fails. | Owner isolation, stale revisions, duplicate messages and grading tested in SQLite. Recovery export and PostgreSQL concurrency still need checks. |
| Document jobs | Conditional failure updates prevent enqueue or worker failure handlers from reinserting removed rows. | Code review only. Test concurrent processing and deletion with disposable PostgreSQL and storage. |

## Release gates

1. Resolve and lock the [missing packages](DEPENDENCIES.md) in an approved test environment. Run the skipped authentication and rate-limit tests with mocked mail and counters. Add reset-code expiry, stale-session, concurrent refresh and deletion tests. Verify authenticated access with two browser accounts.
2. Exercise Alembic from an empty PostgreSQL database and a realistic upgrade copy. Test constraint enforcement, transaction rollback, backup restoration and private object access. Separate database roles. Review collection replacement on autosave, apply quotas and paginate large snapshots.
3. Isolate PDF parsing from application secrets and restrict worker network permissions. Add durable enqueue and retry handling, storage reconciliation, retention and verified erasure. Currently a crash can leave a queued document pending or a storage object orphaned. Local parsing runs in-process. Only use trusted sample PDFs.
4. Verify the configured Gemini models, actual SSE behavior, evidence quality, age safeguards, request budgets and provider data handling before enabling student content. Evaluate the school or guardian privacy requirements for the intended deployment. No hosted service was accessed during this review.
5. Validate TLS and proxy identity, Redis availability, real scheduled jobs, rate limits under load, secret redaction and user-visible recovery. Review bundle splitting, keyboard navigation, zoom and additional device sizes. The default build still selects demo mode. Use explicit server mode for authenticated builds.

