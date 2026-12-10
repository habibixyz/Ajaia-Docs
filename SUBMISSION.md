# Submission Overview — Ajaia Docs

**Candidate:** Tanvir Khan (`tanvirk140@gmail.com`)  
**Role:** AI-Native Full Stack Product Engineer — Ajaia LLC

---

## Live Links & Demo Credentials

- **Live Deployment URL:** `[INSERT DEPLOYED URL HERE]`
- **Walkthrough Video URL:** See [`WALKTHROUGH_VIDEO_URL.txt`](./WALKTHROUGH_VIDEO_URL.txt) (`[INSERT LOOM / YOUTUBE LINK HERE]`)

### Reviewer Test Accounts
Click any of the three **One-Click Reviewer Accounts** on the login screen (or use the **Switch User** bar inside the workspace):
- **Alex Rivera:** `alex@ajaia.demo` / `demo-password` (owns `Q3 Internal Productivity Suite`, private notes; has Editor & Viewer access to docs from Maya & Sam)
- **Maya Chen:** `maya@ajaia.demo` / `demo-password`
- **Sam Patel:** `sam@ajaia.demo` / `demo-password`

---

## Included Deliverables

1. **Source Code** (`src/`, `package.json`, `vite.config.ts`, `Dockerfile`, `render.yaml`, `railway.json`)
2. **[`README.md`](./README.md)** — Local setup, run instructions, supported file formats (`.txt`, `.md`, `.docx`), seeded accounts, deployment notes, and scope status
3. **[`ARCHITECTURE.md`](./ARCHITECTURE.md)** — Architecture note covering prioritization, data model, tradeoffs, and deliberate scope cuts
4. **[`AI_WORKFLOW.md`](./AI_WORKFLOW.md)** — AI-native workflow note covering tools used, accelerations, rejected/modified outputs, and verification
5. **[`SUBMISSION.md`](./SUBMISSION.md)** — This submission index
6. **[`WALKTHROUGH_VIDEO_URL.txt`](./WALKTHROUGH_VIDEO_URL.txt)** — Text file containing the 3–5 minute walkthrough video link
7. **`sample-imports/`** — Sample `.md` and `.txt` files ready to test the file-import workflow

---

## 2-Minute Reviewer Verification Flow

1. Open the app and click **Alex Rivera** (`alex@ajaia.demo`).
2. Observe the **Owned by me** vs **Shared with me** tabs and ownership/permission badges on document cards.
3. Click **New Document**, write formatted text (Heading, **Bold**, *Italic*, <u>Underline</u>, bulleted list), rename the title, wait for `Saved` (or press `Ctrl+S`), and refresh the browser (`F5`) — your document reopens with formatting intact.
4. Click **Import File** on the dashboard and upload `sample-imports/release-checklist.md` (or any `.txt`/`.md`/`.docx` file). Confirm it becomes a new editable document; try uploading a `.pdf` to verify clear validation feedback.
5. Open **Share** on an owned document, grant `sam@ajaia.demo` **Viewer** access, then click **Sam** in the top **Switch User** bar to verify the document appears under **Shared with me** in read-only mode.
