# Ajaia Docs — Lightweight Collaborative Document Editor

A focused full-stack collaborative document workspace built for the **Ajaia LLC — Full Stack Product Engineer** assessment.

## Key Capabilities

- **Document Creation & Rich-Text Editing**: Create, rename, auto-save (`Ctrl/Cmd+S` or 800ms debounce), reopen, and delete documents using a TipTap (ProseMirror) editor supporting **Bold**, *Italic*, <u>Underline</u>, Strikethrough, Inline Code, Headings (`H1`, `H2`, `H3`), Bulleted & Numbered Lists, Blockquotes, and Undo/Redo.
- **File Upload & Import**: Upload **`.txt`**, **`.md`**, or **`.docx`** files (up to 5 MB) either as a **new editable document** from the dashboard or **append/replace into an existing draft** inside the editor. Unsupported file types and empty/oversized files are rejected with clear validation messages.
- **Document Sharing & Role Enforcement**: Share owned documents with teammates as **Editor** (can rename, edit, and import into draft) or **Viewer** (read-only + export). Dashboard tabs clearly separate **All**, **Owned by me**, and **Shared with me**, with server-side `403 Forbidden` enforcement on unauthorized edits, shares, or deletions.
- **Persistence**: Documents, sanitized rich-text HTML, and sharing ACLs persist in **SQLite** (`./data/ajaia-docs.db`) locally with zero setup, or **PostgreSQL** automatically when `DATABASE_URL` is configured.
- **Markdown Export (Bonus)**: Export any accessible document as a `.md` file directly from the editor toolbar.

---

## Supported File Types for Upload

- **`.txt`** — Plain text converted into structured paragraphs
- **`.md`** — Markdown converted into formatted headings, lists, and inline styles (`marked` + `sanitize-html`)
- **`.docx`** — Word documents converted into rich text (`mammoth` + `sanitize-html`)
- **Maximum file size:** 5 MB

Files with any other extension (e.g., `.pdf`, `.exe`, `.png`) are rejected both in the UI picker and on the backend (`400 Bad Request`).

---

## Seeded Reviewer Accounts & Credentials

The database seeds three workspace accounts on first startup. You can sign in using the **One-Click Reviewer Accounts** panel on the sign-in screen, switch users instantly via the **Switch User** bar in the top navbar, or log in manually:

| Name | Email | Password | Role Label |
| --- | --- | --- | --- |
| Alex Rivera | `alex@ajaia.demo` | `demo-password` | Product Lead |
| Maya Chen | `maya@ajaia.demo` | `demo-password` | Staff Engineer |
| Sam Patel | `sam@ajaia.demo` | `demo-password` | Product Designer |

You can also register a brand-new account from the **Create account** tab on the login screen.

---

## Local Setup & Run Instructions

### Prerequisites
- Node.js **v20+** (tested on Node v22.22.0)
- npm **v10+**

### 1. Install Dependencies
```bash
npm install
```

### 2. Run in Development Mode (API + Vite Hot Reload)
```bash
npm run dev
```
- Frontend: `http://localhost:5173` (proxies `/api/*` to `:3001`)
- Backend API: `http://localhost:3001`
- Local SQLite DB is created automatically at `./data/ajaia-docs.db` and seeded on first run.

### 3. Run Automated Tests & Typecheck
```bash
npm run typecheck
npm test
```

### 4. Run Production Build Locally
```bash
npm run build
npm start
```
Serves both the compiled Express API and Vite React frontend at `http://localhost:3001`.

---

## Deployment Notes

This repository ships ready to deploy as a single Node.js web service:
- **Render**: Blueprint included in [`render.yaml`](./render.yaml) (set `DATABASE_URL` to a free Postgres instance for persistent storage across container restarts, or rely on SQLite for quick evaluation).
- **Railway**: Config included in [`railway.json`](./railway.json).
- **Docker**: [`Dockerfile`](./Dockerfile) builds and runs the production bundle on port `3001`.

Environment variables (see [`.env.example`](./.env.example)):
- `PORT` — HTTP port (default `3001`)
- `SESSION_SECRET` — HMAC secret for signed session cookies
- `SQLITE_PATH` — Local SQLite file path (default `./data/ajaia-docs.db`)
- `DATABASE_URL` — Optional PostgreSQL connection string (overrides SQLite when set)

---

## Scope & Roadmap Disclosure

### What Is Working End-to-End
- Account authentication, registration, and 1-click demo account switching (`HttpOnly` HMAC-signed session cookies)
- Document creation, inline renaming, debounced auto-save + manual `Ctrl+S` save, reopen across page refresh and server restarts, and owner-only deletion
- Rich-text editing (bold, italic, underline, strike, inline code, H1/H2/H3, bulleted/numbered lists, blockquote, undo/redo)
- `.txt`, `.md`, and `.docx` upload into a new document or into an existing draft (append/replace) with server-side validation and HTML sanitization
- Sharing with `Editor` / `Viewer` roles, access revocation, visual ownership badges, and read-only enforcement
- Markdown (`.md`) export
- Automated API & persistence test suite (`vitest` + `supertest`)

### What Was Intentionally Deprioritized
- **Real-time multi-cursor CRDT/OT syncing (WebSockets/Yjs)**: Chose reliable request-backed persistence and explicit save states over complex live-cursor conflict resolution to stay well-scoped within 4–6 hours.
- **Inline comments / suggestion threads & version history UI**: Left out to keep the editor canvas crisp and core sharing/import flows rock-solid.
- **Arbitrary binary attachments (images/PDF storage)**: Scoped uploads to product-relevant `.txt`, `.md`, and `.docx` document ingestion without requiring paid S3/object storage.

### What I Would Build Next (With Another 2–4 Hours)
1. **Document Version History**: Snapshot revisions on major saves or imports with diff preview and one-click restore.
2. **Real-Time Presence & Lightweight Live Updates**: Server-Sent Events (SSE) or WebSocket notifications when another collaborator updates a shared document.
3. **End-to-End Playwright Browser Tests**: Automate rich-text toolbar formatting, file dropzone upload, and multi-user sharing flows in a real browser.
