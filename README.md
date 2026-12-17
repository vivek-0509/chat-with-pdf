# 📓 chat-with-pdf

Upload a PDF or TXT, ask questions in natural language, and get answers grounded **strictly** in the document, with citations included. A Google NotebookLM-style RAG application built on **Next.js (App Router)**.

- **Framework:** Next.js 15 (App Router) + TypeScript
- **LLM:** Google Gemini (`gemini-2.5-flash`)
- **Embeddings:** Google `gemini-embedding-001` (3072-dim)
- **Vector DB:** Supabase (Postgres + pgvector)

---

## ✨ Features

- 📤 PDF / TXT upload via the browser
- 🔍 Full RAG pipeline: chunk, embed, store, retrieve, generate
- 🧠 **Per-document isolation**: every chunk is tagged with its document's id, and search is filtered to that id
- 📄 **Page citations** for every answer
- 🛑 **Hallucination-resistant**: refuses to answer outside document scope

---

## 🗂️ Project Structure

```
.
├── app/
│   ├── layout.tsx
│   ├── page.tsx                # client UI: upload + chat
│   ├── globals.css
│   └── api/
│       ├── upload/route.ts     # POST /api/upload
│       └── chat/route.ts       # POST /api/chat
├── lib/
│   ├── ingest.ts               # chunking + embedding + Supabase insert
│   ├── supabase.ts             # server-side Supabase client
│   └── retriever.ts            # vector search + Gemini grounded generation
├── package.json
├── next.config.mjs
├── tsconfig.json
├── .env.local                  # your secrets (git-ignored)
└── .env.example
```

---

## ⚙️ Setup

### 1. Prerequisites

- Node.js **20+**
- A free **Gemini API key**: https://aistudio.google.com/apikey
- A free **Supabase** project: https://supabase.com/dashboard/new

### 2. Install

```bash
git clone git@github.com:kalyani2502/chat-with-pdf.git
cd chat-with-pdf
npm install
cp .env.example .env.local
```

Then, once, in the Supabase dashboard: **SQL Editor → New query**, paste the contents of [`supabase/setup.sql`](supabase/setup.sql) and click **Run**. It creates the `documents` table and the `match_documents` search function.

### 3. Configure `.env.local`

| Variable | Description |
|---|---|
| `GEMINI_API_KEY` | API key from Google AI Studio (used for embeddings + generation). |
| `SUPABASE_URL` | Project URL (e.g. `https://abcdefgh.supabase.co`). Project Settings → Data API. |
| `SUPABASE_SERVICE_ROLE_KEY` | The **secret** key (`sb_secret_...`) or legacy `service_role` key. Project Settings → API Keys. Server-only: never expose it to the browser. |
| `PORT` | Optional, defaults to `3000`. |

### 4. Run

```bash
npm run dev
# → http://localhost:3000
```

For production:
```bash
npm run build
npm start
```

---

## 🧬 RAG Pipeline

| Stage | Tool | Detail |
|---|---|---|
| **Load** | `PDFLoader` / `TextLoader` | One Document per page (PDFs) so page numbers propagate. |
| **Chunk** | `RecursiveCharacterTextSplitter` | `chunkSize: 500`, `chunkOverlap: 100` |
| **Embed** | `gemini-embedding-001` (Google) | `RETRIEVAL_DOCUMENT` for indexing, `RETRIEVAL_QUERY` for queries (asymmetric, better recall) |
| **Store** | Supabase pgvector | One `documents` table; each chunk carries its document's id (`doc_<uuid>`) and every search is filtered to it |
| **Retrieve** | Cosine similarity | Top **k=8** chunks, then graded by the CRAG evaluator |
| **Generate** | `gemini-2.5-flash`, temperature 0.1 | Strict system prompt enforces document-only answers |

### Chunking strategy: why 500/100?

The `RecursiveCharacterTextSplitter` is configured with chunk size **500 characters** and **100 char overlap** (~20%). Splits priority: `["\n\n", "\n", ". ", " ", ""]`.

- Smaller chunks give higher precision at retrieval time.
- 20% overlap prevents context loss at chunk boundaries.
- The recursive separator list almost never splits mid-sentence.

### Hallucination prevention (4 layers)

1. **Strict system prompt** with absolute rules + explicit refusal phrase: `"I couldn't find that in the document."`
2. **Temperature 0.1**, near-deterministic generation.
3. **Per-document collection**, query for doc A literally cannot retrieve doc B's vectors.
4. **Citations rendered in UI**, every claim is verifiable.

---

## 🔌 API Reference

### `POST /api/upload`

multipart/form-data, field `file` (PDF or TXT, ≤ 15 MB).

```json
{ "collectionId": "doc_abc123…", "fileName": "node.pdf", "chunkCount": 142 }
```

### `POST /api/chat`

```json
{ "collectionId": "doc_abc123…", "question": "What is the event loop?" }
```

Response:
```json
{
  "answer": "The event loop is... [p. 4]",
  "sources": [
    { "page": 4, "snippet": "The event loop is what allows Node.js..." }
  ]
}
```

---

## 🚀 Deployment

### Vercel (recommended)

1. Push this repo to GitHub.
2. Import the repo on [vercel.com](https://vercel.com/).
3. Add env vars: `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
4. Deploy.

> **Vercel function note:** PDF parsing on large files can exceed the 10s default timeout. The route handlers set `maxDuration = 60`; on the Hobby tier that maps to 60s, which is enough for assignment-scale documents.

### Supabase

The free plan is sufficient. Run `supabase/setup.sql` once, then paste the project URL and secret key into Vercel's env vars. Free projects pause after a period of inactivity; restore them from the dashboard before a demo.

> **Upload size on Vercel:** Vercel limits function request bodies to about 4.5 MB, so larger PDFs fail on the deployed site even though the app accepts up to 15 MB locally.

---

## 🛡️ Notes & Limitations

- Uploaded files are written to `os.tmpdir()` and deleted after ingestion.
- Uploaded documents stay in the `documents` table. Add a cleanup job if you expect heavy use.
- Scanned PDFs without a text layer won't extract text. OCR is out of scope.
- No auth. Anyone with the URL can upload. Add auth before exposing publicly.

---

## 📜 License

MIT
