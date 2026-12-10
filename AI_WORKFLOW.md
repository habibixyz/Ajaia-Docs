# AI-Native Workflow Note

## 1. AI Tools Used
- **Antigravity AI Agentic Coding Assistant** (IDE + terminal integration) for architecture planning, full-stack TypeScript implementation, test generation, and documentation drafting.

## 2. Where AI Materially Sped Up Work
- **End-to-end boilerplate & vertical slice**: Generating the shared TypeScript contracts (`src/shared/types.ts`), dual `SqliteStore` / `PostgresStore` persistence adapter, and Express routes with Zod validation in minutes rather than hours.
- **Editor & parser integration**: Quickly wiring TipTap extensions (`StarterKit`, `Underline`, `Placeholder`) alongside `marked` and `mammoth` with a unified `sanitize-html` allowlist.
- **Automated integration tests**: Scaffolding the `vitest` + `supertest` suite covering auth, file import edge cases, role-based access control (`403` boundaries), and SQLite persistence across restarts.

## 3. What AI-Generated Output I Changed or Rejected
- **Rejected Node's built-in `node:sqlite`**: Initial exploration showed `node:sqlite` emits `ExperimentalWarning` on Node 22 and breaks entirely on Node 18/20. I switched to `better-sqlite3` with a `PostgresStore` fallback so any reviewer environment runs cleanly.
- **Fixed cookie `secure` attribute logic**: Generic production cookie templates often hardcode `secure: NODE_ENV === 'production'`, which breaks local `npm start` testing over `http://localhost` in some clients. I changed `setSessionCookie` to check `req.secure || req.headers['x-forwarded-proto'] === 'https'` so both HTTPS cloud proxies and local HTTP production runs work properly.
- **Prevented TipTap cursor-jump re-sync bug**: Naively calling `editor.commands.setContent(doc.contentHtml)` inside a React `useEffect` on every `doc.contentHtml` update resets the user's cursor during auto-save. I restricted `setContent` synchronization to document ID / permission changes and explicit file-import callbacks while tracking `lastSavedRef`.
- **Rejected over-scoped Yjs/WebSocket collaboration**: Resisted adding live multi-cursor syncing so the 4–6 hour budget stayed focused on durable persistence, clean UX, and tested authorization boundaries.

## 4. Verification of Correctness, UX & Reliability
- **Static safety**: Verified `tsc --noEmit` across both client (`tsconfig.json`) and server (`tsconfig.server.json`) configs.
- **Automated integration tests**: Ran `vitest` + `supertest` against real temporary SQLite files, verifying:
  - Unauthenticated requests are rejected (`401`)
  - Edits survive closing and reopening the database file
  - `viewer` edits/imports/deletes and non-owner shares fail with `403`
  - Unsupported upload extensions (`.pdf`), empty files, and corrupt `.docx` files return clean `400` errors
- **Production build & manual flow verification**: Verified `vite build` + `tsc -p tsconfig.server.json` produces a working single-server bundle (`npm start`) and tested all core flows (create, format, auto-save, refresh, import, share, switch user).
