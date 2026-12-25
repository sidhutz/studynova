<a id="top"></a>

<h1 align="center"><img src="docs/readme/cover.svg" width="100%" alt="StudyNova AI — Read, recall and review"></h1>

<p align="center">
<a href="#study-from-a-pdf-on-windows"><img src="docs/readme/read.svg" width="32%" alt="Read — Explore each page"></a>
<a href="#follow-the-data"><img src="docs/readme/recall.svg" width="32%" alt="Recall — Trace each answer"></a>
<a href="#storage"><img src="docs/readme/review.svg" width="32%" alt="Review — Find saved work"></a>
</p>

StudyNova turns searchable PDFs into revision cards, editable notes, quizzes, mind maps and study plans. Select a card above to explore the reader, quiz flow or storage options.

**[Follow the data](#follow-the-data) · [Choose a mode](#modes) · [Windows sign-in](#google-sign-in-on-this-windows-computer) · [Offline setup](#run-locally-on-windows) · [API reference](backend/API.md) · [Checks](#verification)**

<a href="docs/flow/index.html"><img alt="Animated local study flow. A PDF moves from React to Python, through PyMuPDF and SQLite, then returns as a quiz. Answers go back to the API for grading." src="docs/flow/journey.gif" width="100%"></a>

**[Interactive walkthrough](docs/flow/index.html)** · [Still diagram](docs/flow/overview.png) · [Animation source](docs/flow/render.py)

Open `docs/flow/index.html` locally in a browser to select nodes, play or pause the animation, and inspect the code behind each step. GitHub displays the HTML source. The animation illustrates the local path using sample labels and does not read your workspace.

## Follow the data

| 01–02 · Intake | 03–04 · Storage | 05–06 · Practice |
| --- | --- | --- |
| **React → Python** | **PyMuPDF → SQLite** | **API → React → API** |
| Select a document. The API validates its size and PDF markers. | Extract page text and optional image crops. Save the document and search index. | Choose a quiz. Submit answers and review your score with page references. |
| [Request client](api.ts) | [Local reader](backend/app/services/pdf_reader.py) | [Scoring](backend/app/services/study.py) |

<details open>
<summary><strong>How one PDF powers six study tools</strong></summary>

```mermaid
flowchart TD
    A[PDF upload] --> B{Valid and readable?}
    B -->|No| X[Show a file error]
    B -->|Yes| C[Extract text by page]
    C --> D[(Local SQLite)]
    D --> E[Select document]
    E --> F[Page reader]
    E --> G[Rank passages]
    G --> H[Smart notes]
    G --> I[Flashcards]
    G --> J[Mind map]
    G --> K[Study plan]
    G --> L[Practice quiz]
    L --> M[Grade on server]
    M --> N[Attempt history]
    H & I & J & K --> O[Save workspace]
    O --> D
    N --> D
    classDef ui fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef data fill:#ccfbf1,stroke:#0d9488,color:#134e4a
    classDef warn fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    class A,E,F,H,I,J,K,L ui
    class C,D,G,M,N,O data
    class X warn
```

The page reader formats extracted lines into headings and expandable boxes. Quick revision selects up to five important passages. A quiz can draw from a larger pool. The local pipeline works offline with searchable text.

[Visual reader](VisualPage.tsx) · [Ranking](backend/app/services/revision.py) · [PDF activities](backend/app/services/pdf_study.py)

</details>

<details>
<summary><strong>What happens when I edit a note and reload?</strong></summary>

```mermaid
sequenceDiagram
    participant UI as React and Zustand
    participant API as Study API
    participant DB as SQLite
    UI->>API: GET /api/v1/workspace
    API->>DB: Load workspace and revision
    DB-->>API: Stored collections
    API-->>UI: Workspace snapshot
    UI->>UI: Edit note
    UI->>API: PUT /api/v1/workspace with revision
    alt Revision matches
        API->>DB: Commit changes
        API-->>UI: New revision
    else Concurrent update
        API-->>UI: 409 conflict
    end
```

Wait for saving to finish before refreshing. On reload the browser requests the saved snapshot again. [Workspace implementation](backend/app/services/workspace.py)

</details>

<a id="storage"></a>

<details open>
<summary><strong>Where is my data saved?</strong></summary>

| Mode | Storage | Access |
| --- | --- | --- |
| Windows sign-in launcher | `%LOCALAPPDATA%\StudyNovaAI\accounts.sqlite3` | Signed-in accounts |
| Local API | `backend/study.sqlite3` | Single development workspace without login |
| Demo | Browser storage | Current browser profile |
| Intended production stack | PostgreSQL and object storage | Requires separate infrastructure and verification |

The Windows launcher and local API use different databases. Switching modes leaves the previous workspace in place. The local PDF reader stores extracted content and may retain image crops. Keep your original files separately.

[Authentication](backend/AUTHENTICATION.md) · [Dependency list](backend/DEPENDENCIES.md) · [Deployment readiness](backend/READINESS.md)

</details>


## Google sign-in on this Windows computer

> [!IMPORTANT]
> **Windows sign-in** requires a configured local OAuth launcher. For a workspace without credentials, use [offline setup](#run-locally-on-windows).

Open two PowerShell terminals in the project root. Skip any server that is already running.

**Terminal 1 · Account API**

```powershell
powershell.exe -NoProfile -File .\backend\start-auth.ps1
```

**Terminal 2 · React app**

```powershell
npm.cmd run dev
```

Open http://127.0.0.1:5173/ using this exact host. The Google client is in external testing mode. First-time users enter a display name and choose their language. Sign out to return to the Google screen. Do not run local.py alongside start-auth.ps1 as both bind to port 8000. The standalone demo uses the same frontend port and is available separately via dev:demo.

The launcher uses the Windows user's protected OAuth file and separate SQLite database under %LOCALAPPDATA%\StudyNovaAI. Never copy this directory into the project or share its contents. The old backend/study.sqlite3 is separate. See [authentication checks](backend/AUTHENTICATION.md).


[Google sign-in, migrations and offline verification](backend/AUTHENTICATION.md). The Windows development launcher enables Google for the local test audience.

React 18, TypeScript, Vite and Tailwind frontend with a Python study API. The original demo remains available. The local database mode works with the tools already on this computer. The full PostgreSQL stack needs separate configuration and verification.

## Run locally on Windows

From this project folder, open two PowerShell terminals. These commands use the existing installation.

**Terminal 1 · Local API**

```powershell
python -B backend/local.py
```

**Terminal 2 · React app**

```powershell
npm.cmd run dev:local
```

Open http://127.0.0.1:5174 and keep both terminals open. Use Ctrl+C to stop each. The local API binds to 127.0.0.1:8000. The first workspace request creates backend/study.sqlite3. To initialize explicitly, run the following from backend.

```powershell
python -B -m scripts.seed
```

> [!WARNING]
> **Local storage** uses a single-user development database. Anyone with local access may read it. The folder is under OneDrive and may sync. Use disposable sample data and trusted, searchable PDFs only. Local mode stores extracted text and page information. It does not keep original PDF binaries or send content to Gemini. Back up the SQLite file with the server stopped. Preserve the original when restoring.

Try creating a note, waiting for the saving indicator to clear, then refreshing. Try a quiz with All Topics and all difficulties. Upload a PDF and ask for a term to get matching passages. Finish a focus session to populate Progress. Settings contains export and notifications. No credentials are needed. This mode deliberately has no external AI, login or periodic worker. AI calls return an explicit unavailable error.

## Modes

| Command | Data |
|---|---|
| `npm.cmd run dev` | Sign-in first on port 5173. Requires the authenticated API for login. |
| `npm.cmd run dev:demo` | Original demo on port 5173 with browser storage and simulated responses |
| `npm.cmd run dev:local` | Local Python and SQLite, port 5174 |
| `npm.cmd run dev:server` | Authenticated API via Vite proxy on port 5173, requires configured stack |
| `npm.cmd run build -- --mode server` | Static frontend for an authenticated deployment |

The default build still targets the demo. Use server mode explicitly for real deployments. VITE_STUDYNOVA_MODE can override the mode with demo, local or server. VITE_API_BASE defaults to /api/v1 and must be a same-origin path. Never use VITE_ for secrets. The browser does not import the demo snapshot into either database.

## Project layout

- studynova_ai.tsx retains the original views, styling, navigation and Zustand actions.
- api.ts handles typed requests, session refresh, file transfer and SSE.
- vite.config.ts selects the demo question bank and limits development file access.
- backend/app/api/v1 contains authentication and shared routes.
- backend/app/database defines schema, transactions, owner filters and development seeds.
- backend/app/services implements workspace validation, scoring, scheduling, analytics and PDFs.
- backend/app/integrations and workers contain the AI provider and Celery jobs.
- backend/migrations contains Alembic. backend/tests contains Python checks.
- frontend-smoke.mjs renders the 12 views and tests a store round trip.
- compose.yaml and .github/workflows/checks.yml describe the future runtime and manual CI.

## Verification

```powershell
npm.cmd run typecheck
node frontend-smoke.mjs
python -B backend/scripts/proxy_check.py
npm.cmd run build -- --mode localdb --outDir .build-check/local-check
Set-Location backend
python -B -m unittest discover -s tests -v
```

Proxy check temporarily needs ports 5174 and 8000 free. It uses RAM and checks that a direct question-bank request is denied. Vite prints an expected warning. No lint script exists. The smoke test uses React server rendering and an in-memory database. It does not simulate a complete browser session.

See [end-to-end tests and storage locations](backend/END_TO_END.md), [browser checks and readiness review](backend/READINESS.md), [backend operations](backend/README.md), [integration map and HTTP contract](backend/API.md), [dependency approval list](backend/DEPENDENCIES.md) and [phase record](backend/STATUS.md).

## Study from a PDF on Windows

In the authenticated local app or localdb, open Documents and choose Upload PDF. Use trusted, searchable files with complete sentences. Try the missing word on the document first. Open a quiz for multiple choice, true/false or short answers. Results include the source passage and page. Use Generate smart note, Generate flashcards, Create mind map or Plan reviews to save material in the corresponding view. Quiz from PDF on a linked note selects its original document. Wait for saving to finish before reloading.

| File size | Pages | Extracted characters | Reader timeout |
| :---: | :---: | :---: | :---: |
| **8 MiB** | **150** | **500,000** | **20 seconds** |

The local reader requires searchable text. It rejects encrypted files and embedded attachments. Parsing runs in a separate process. This is not a full security sandbox. There is no OCR. Keep the original PDF yourself. The local database holds extracted text, metadata, search data and saved activities. Deleting a source does not erase separately saved notes or cards.

Local practice uses sentences and keywords from the selected document. It samples up to 90 passages across up to 30 pages. Short or repetitive documents may produce fewer questions. Check answers against the cited text, especially for tables and multi-column pages. Document search matches keywords. These local features require no external model.

### Quick revision

> [!TIP]
> **Test yourself** hides answers. Use **Got it** to mark a card, then **View page** to check the source.

Documents opens a revision sheet for searchable PDFs with usable passages. It ranks definitions and recurring terms, reduces overlap and shows up to five source sentences. Use View page or Page reader to verify context. Choose Plain text to see the extracted lines without formatting. New uploads can retain up to two small JPEG crops from selected pages in the local database. Crops may include surrounding page content. Files with no suitable raster image use a keyword map. Re-uploading the identical file can add previews to an older document without changing its ID.

An explicit example in sampled PDF passages takes priority. Otherwise a matching example from a small offline library is labelled Everyday example. Topics without a match may have no example. Generate smart note saves editable text and links the visual to its source document. Earlier notes remain available. Removing the source also removes access to its visual in linked notes.

[↑ Back to top](#top)
