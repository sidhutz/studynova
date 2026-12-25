# StudyNova integration contract and inspection

Vite main.tsx mounts one App. RouteId switches views in memory. Tailwind scans the TSX, theme uses CSS variables. No router, network calls, login, query library or existing backend. The studynova_ai_state_v1 snapshot stores theme, conversations, documents, notes, flashcards, tasks, quizHistory, mindMapNodes and profile. Empty arrays currently reload fixtures. Keep demo separate. Never import that snapshot automatically.

All paths below use /api/v1. JSON except raw PDF and SSE. X-StudyNova: 1 and exact Origin for browser mutations. Errors carry detail. GET /workspace hydrates Zustand. PUT /workspace accepts revision plus editable fields and returns incremented revision or 409. IDs are owner scoped. Selectors, modals, drag state and timer ticks remain local.

| View | Existing source | Server boundary |
|---|---|---|
|Overview, Progress|SUBJECTS, WEEKLY_ACTIVITY, MONTHLY_TREND, synthetic heatmap, fixed date|workspace.analytics from sessions and attempts|
|Tutor|INITIAL_CONVERSATIONS, delayed generateSimulatedTutorReply, fake voice, attachment name|workspace.conversations with nested messages, POST /chat SSE text/mode/lang/history|
|Documents|INITIAL_DOCUMENTS, timer, canned retrieval|POST /documents PDF, GET /documents, DELETE /documents/{id}, chat documentId|
|Notes|INITIAL_NOTES, canned assist|workspace.notes, Markdown plain text, folder, tags, pinned, chat|
|Quizzes|QUIZ_BANK, INITIAL_QUIZ_HISTORY, local answer key and date|POST /quizzes topic/difficulty/count/timed, POST /quizzes/{id}/submit answers by question ID|
|Flashcards|INITIAL_DECKS and INITIAL_FLASHCARDS, fixed dates|workspace.flashcards, review events, ISO dates|
|Planner|INITIAL_TASKS, weekday slots, transient Pomodoro|workspace.tasks, POST /sessions minutes and subjectId|
|Mind maps|INITIAL_MINDMAP, mm_root|workspace.mindMapNodes parentId, x/y, collapsed, label, note, color|
|Settings, Profile|INITIAL_PROFILE, demo reset|workspace.profile and theme, session logout|
|Help|static FAQ and simulated feedback|informational only|

No existing UI for account recovery, notification inbox, administrator, multiple maps or recurring rule editor. Current quiz renderer expects option indices. Keep live answer fields absent until grading.

## HTTP details

The React interfaces in studynova_ai.tsx define camelCase resources. The local adapter exposes the shared subset. Authentication, cloud-generated content, cached statistics and background jobs require server mode. Successful responses default to 200. Error examples include {"detail":"Not found"} with 404 and {"detail":"Sign in required"} with 401. Invalid payloads return 422, invalid media 415, oversized requests 413, stale edits or repeat submissions 409, throttling 429 and unavailable integrations 503.

All browser API requests use X-StudyNova: 1. Mutations also require an exact Origin. After hydration the client sends X-Study-Account to detect changes in the signed-in browser identity. The server derives ownership from HttpOnly cookies. Account identifiers in the payload never grant access. Use same-origin requests. No permissive cross-origin access is configured.

| Method and path | Input | Successful response |
|---|---|---|
| GET /health | none | mode string inside an object |
| GET /health/ready | server only | ready boolean |
| POST /auth/google/start | empty object | Google authorization URL and a temporary HttpOnly cookie when enabled |
| GET /auth/google/callback | single state and code or error | 303 to a fixed application fragment |
| POST /auth/google/link, /auth/google/unlink | current password | authorization URL or linked false |
| GET /users/methods | session | password, google and googleEnabled booleans |
| POST /auth/resend | email | 202 if accepted |
| POST /auth/change-password | password and new_password | revokes old sessions and issues new cookies |
| POST /users/deletion-code | Google-only session | 202 after sending a code |
| POST /auth/register, /auth/login | email and password of 12 to 128 characters | registration 202 detail or login authenticated boolean and cookies |
| POST /auth/verify | code | verified boolean |
| POST /auth/forgot, /auth/reset | email for forgot, code and password for reset | 202 detail or reset boolean |
| POST /auth/refresh, /auth/logout | empty object and cookies | authenticated boolean, rotated or cleared cookies |
| GET /users/sessions, DELETE /users/sessions/{id} | current user | array of id, expires, current objects or 204 |
| GET /users/export | none | JSON data by collection, excludes secrets, private keys, audit logs and PDF binaries |
| DELETE /users/me | current server session and JSON body with password or Google-only deletion code for reauthentication | 204 on successful deletion |
| GET /admin/count | administrator | users count |
| GET /workspace | none | account, revision, theme, profile, tasks, decks, flashcards, conversations, notes, mindMapNodes, quizHistory, documents and analytics |
| PUT /workspace | account, revision, profile, theme, full tasks, decks, flashcards, conversations, notes, mindMapNodes and optional reviews object mapping card ID to rating arrays | revision and scheduled flashcards |
| GET /notes/{id}/versions | existing owned note | up to 20 snapshots with revision and savedAt, newest first |
| GET /attempts/{id} | owned graded attempt | attempt, reviewed questions and submitted answers keyed by question ID |
| GET /notes | server only, q, offset, limit from 1 to 100 | most recently updated notes first |
| POST /sessions | minutes 1 to 180, subjectId | recalculated analytics |
| GET /analytics | none | hours by subject, weekly, monthly, dailyHours, heatmap, streak, bySubject, mastery, documents |
| POST /documents?name=course.pdf | application/pdf bytes | StudyDocument, 200 local or 202 queued server |
| GET /documents, DELETE /documents/{id} | none | StudyDocument array or deleted boolean |
| POST /documents/search | query and optional documentId | up to five document, page and text objects |
| POST /chat | text, lang en or hi, mode simple, detailed or exam, optional history and documentId | text/event-stream, JSON data frames carrying text, done or error |
| POST /generate/cards, /generate/map | topic, optional documentId | cards with front and back or branches with label and note |
| POST /quizzes | topic, difficulty all/foundational/intermediate/exam, count 1 to 30, timed boolean, optional server kind choice/boolean/short and documentId | id and questions array without solutions |
| POST /quizzes/{id}/submit | answers object with question IDs mapped to zero-based indices or short text | attempt with score, total, durationSec, date, plus refreshed analytics and reviewed questions containing correct flag and explanation |
| GET /notifications, PATCH /notifications/{id} | empty object for PATCH | alert list or updated read alert |
| POST /notifications/read | ids array of 1 to 50 notification IDs | distinct owned IDs marked read, 404 for an unknown ID with no partial update |

A workspace PUT replaces the editable collections. Start from the latest GET, preserve all IDs and arrays, and send parents before children. Omitting an existing record from an editable collection removes it. Never retry a 409 with a newer revision until user edits have been reconciled. The UI stores finished tutor messages through workspace saves. The streaming endpoint does not independently append a message.

Example local practice request

    {"topic":"All Topics","difficulty":"all","count":3,"timed":false}

Example tutor request for configured server mode

    {"text":"Explain the difference between a process and a thread","mode":"simple","lang":"en","history":[]}

Sample SSE framing

    data: {"text":"A process "}

    data: {"done":true}


## First sign-in and Smart Notes

Authenticated GET /workspace includes profileRequired. When true, the client shows the profile form before mounting the dashboard. POST /users/profile accepts name, program (empty allowed), defaultLang (hi or en), timeZone and offsetMinutes. It returns 201 with created true or 409 if a profile already exists. The account email comes from the authenticated record. This is a UI onboarding step. Authentication and ownership checks protect the API independently.

Smart Notes in server mode uses POST /chat. Generate from title submits the topic alone. Summary, exam tip and checklist submit the title and note text. The client appends a finished response only if the original title and text still match. Review AI output for accuracy. Local PDF notes group extracted passages by page.

## Local document practice

Send POST requests with a JSON object containing the owned documentId after the upload returns ready. A repeated identical upload reuses that owner's document. The optional warmup object contains prompt and page.

| Path | Additional fields | Response |
|---|---|---|
| /documents/warmup | answer (string) | correct, word, page, line. No graded attempt |
| /documents/search | query (string), documentId optional | Matching excerpts |
| /generate/notes | none | content with page headings |
| /generate/cards | none | cards with front and back |
| /generate/map | none | branches with label and note |
| /generate/plan | none | tasks with up to five distinct titles |
| /quizzes | count (1-30), timed (boolean), kind (choice, short, boolean), difficulty (all, foundational, intermediate, exam) | id and questions with sourcePage. Answers withheld until submission |

Material endpoints return previews. The client saves selected material through workspace persistence. A missing or unusable selected document fails without falling back to bank questions.
