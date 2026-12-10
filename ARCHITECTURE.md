# Architecture Note — Ajaia Docs

## 1. Prioritization & Product Judgment

Given a 4–6 hour delivery constraint and an open-ended "lightweight collaborative document editor" prompt, I prioritized **depth on the core authoring loop** over breadth of Google Docs features:

1. **Reliable editing & persistence first**: A fast, distraction-free TipTap canvas with explicit save feedback (`Saved` / `Saving...` / `Unsaved changes`), `Ctrl+S` support, and URL-hash routing (`#/doc/:id`) so refreshing the browser reopens the exact document from storage.
2. **Product-relevant file ingestion**: Supporting `.txt`, `.md`, and `.docx` import directly into editable rich text (both as a new document and appended/replaced inside an existing draft) creates immediate team utility without needing paid blob storage.
3. **Real server-enforced sharing semantics**: Rather than mocking sharing purely in client state, permissions (`owner`, `editor`, `viewer`) are stored relationally and enforced on every read/write/share/delete endpoint.

### Deliberate Scope Cuts
- **No Yjs / WebSocket OT sync**: Real-time character-level collaboration adds significant infrastructure and conflict-resolution edge cases. Persisted single-writer/turn-based editing with instant account switching cleanly demonstrates multi-user sharing within the timebox.
- **No external paid services**: Zero third-party auth providers or S3 buckets required to run locally or evaluate.

---

## 2. System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│ React 18 + Vite + Tailwind CSS + TipTap (ProseMirror)       │
│  - AuthScreen & Quick Demo Switcher                         │
│  - Dashboard (All / Owned / Shared tabs + Search + Import)  │
│  - RichTextEditor (Toolbar + Debounced Save + Share Modal)  │
└───────────────────────────┬─────────────────────────────────┘
                            │ REST + HttpOnly Session Cookie
┌───────────────────────────▼─────────────────────────────────┐
│ Express API (TypeScript)                                    │
│  - Auth: scrypt password hash + HMAC-SHA256 signed cookies  │
│  - Validation: Zod request schemas + Multer (5 MB limit)    │
│  - File Import: .txt / .md (marked) / .docx (mammoth)       │
│  - Security: sanitize-html allowlist before DB persistence  │
└───────────────────────────┬─────────────────────────────────┘
                            │ DocStore Interface
           ┌────────────────┴────────────────┐
           ▼                                 ▼
   SqliteStore (better-sqlite3)      PostgresStore (pg)
   Default local & zero-config       Enabled when DATABASE_URL is set
```

### Data Model
- **`users`**: `id`, `email` (unique), `name`, `password_hash`, `avatar_color`, `role_label`, `is_demo`, `created_at`
- **`documents`**: `id`, `owner_id` (FK → `users.id`), `title`, `content_html`, `source_file_name`, `created_at`, `updated_at`
- **`document_shares`**: `id`, `document_id` (FK → `documents.id`), `user_id` (FK → `users.id`), `role` (`viewer` | `editor`), `created_at`, `UNIQUE(document_id, user_id)`

---

## 3. Key Implementation Decisions & Tradeoffs

- **TipTap + Sanitized HTML Storage**: Storing sanitized HTML (`sanitize-html` tag allowlist) instead of raw ProseMirror JSON makes `.md` (`marked`) and `.docx` (`mammoth`) imports seamless while preventing stored XSS. The tradeoff is slightly coarser diffing than ProseMirror JSON, which is acceptable until version-diffing is added.
- **Dual Persistence Adapter (`SqliteStore` + `PostgresStore`)**: SQLite via `better-sqlite3` guarantees `npm install && npm run dev` works offline with zero setup for reviewers, while `PostgresStore` (`pg`) activates automatically if `DATABASE_URL` is provided in cloud environments where local container filesystems are ephemeral.
- **HMAC-Signed HttpOnly Cookies (`node:crypto`)**: Avoids extra session store dependencies while maintaining real server-side authentication and enabling a 1-click demo switcher for seeded `@ajaia.demo` accounts.
- **Single-Process Production Build**: Express serves the compiled Vite bundle (`dist/client`) alongside `/api/*` routes on one port, eliminating CORS configuration and simplifying deployment to Render, Railway, or Docker.
