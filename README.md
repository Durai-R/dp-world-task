# DP World Driving Licence Document Intelligence

A guest-access workspace for reading driving licence uploads, reviewing and saving corrections, and asking questions grounded in the uploaded document.

## 1. Technology Stack

| Area | Technology | Role |
|---|---|---|
| Frontend | React, Vite, JavaScript, Axios | Browser workspace, form editing, document preview, and API calls |
| Backend | Node.js, Express | Document, review, export, and Q&A API; serves the production frontend |
| Database | MongoDB with Mongoose | Stores document metadata, page transcriptions, extraction/evidence, and saved reviews |
| File storage | Private local filesystem | Stores original uploads under random server-generated names, outside the public frontend directory |
| AI integration | Gemini via `@google/genai` | Transcribes document pages, extracts structured fields, and answers document questions |
| Validation | Zod and `file-type` | Validates extraction, review and Q&A data; detects upload formats from file bytes |
| PDF processing/export | `pdfjs-dist`, `@napi-rs/canvas`, PDFKit | Renders uploaded PDF pages for AI reading; generates reviewed-detail PDFs |
| Excel export | ExcelJS | Generates reviewed-detail `.xlsx` workbooks |

## 2. Architecture

```mermaid
flowchart LR
  Browser["Browser: React + Vite"] -->|" /api (production) or dev API "| Express["Express server"]
  Express -->|"original upload / preview / retry"| Files[("Private local file storage")]
  Express -->|"metadata, transcriptions, extraction, review"| Mongo[("MongoDB")]
  Files -->|"PDF input"| Render["PDF.js + canvas"]
  Render -->|"page images"| Gemini["Gemini"]
  Express -->|"image pages for transcription"| Gemini
  Gemini -->|"transcribed text and structured extraction"| Express
  Express -->|"save original page text + extracted values/evidence"| Mongo
  Mongo -->|"original page text for retrieval"| Express
  Express -->|"retrieved text chunks for Q&A"| Gemini
  Browser -->|"review corrections"| Express
  Express -->|"saved review, separate from extraction"| Mongo
```

In development, Vite serves React and the client calls Express at `http://localhost:3000/api` by default. Vite also proxies `/api` to port 3000 if `VITE_API_BASE_URL` is unset. The Vite production build writes to `server/client-dist`; Express serves those files and the `/api` routes from the same origin. Production client requests use `/api`.

On upload, Express stores the original privately and creates a MongoDB document record owned by the guest session. Images are read as one page; PDFs are rendered page-by-page in memory. Gemini transcribes pages and then extracts structured values. MongoDB stores the page text and AI extraction, including evidence; reviewer edits are saved separately in `review`, leaving the source extraction intact. Q&A retrieves relevant original page text and does not use reviewer edits.

## 3. Setup and Run Instructions

Requirements: Node.js 20+ with npm, a running MongoDB instance, and a Gemini API key for live document processing and Q&A. PDF rendering uses the installed `pdfjs-dist` and `@napi-rs/canvas` dependencies; no separate PDF renderer is configured. The server needs write access to its private upload directory, which should be persistent in deployment.

Run the following PowerShell commands from the **repository root**:

1. Install dependencies:

   ```powershell
   npm --prefix client install
   npm --prefix server install
   ```

2. Create environment files from the checked-in examples, then edit the server settings:

   ```powershell
   Copy-Item server\.env.example server\.env
   Copy-Item client\.env.example client\.env
   notepad server\.env
   ```

   Set `GEMINI_API_KEY` and, if needed, `MONGODB_URI` in `server\.env`. The client example already configures the local API URL.

3. Run development mode in **two separate terminals**, each opened at the repository root:

   ```powershell
   npm --prefix server run dev
   ```

   ```powershell
   npm --prefix client run dev
   ```

   Open <http://localhost:5173>. The API listens at <http://localhost:3000>.

4. Build the production frontend (repository root):

   ```powershell
   npm run build
   ```

5. Start the production server (repository root, after building):

   ```powershell
   npm start
   ```

   Open <http://localhost:3000>. No public deployment URL is configured in this repository.

| Variable | Where | Default / requirement | Purpose |
|---|---|---|---|
| `PORT` | Server | `3000` | Express listening port |
| `NODE_ENV` | Server | `development` in the example | Production mode also enables secure cookies |
| `MONGODB_URI` | Server | `mongodb://127.0.0.1:27017/document-intelligence` | MongoDB connection |
| `GEMINI_API_KEY` | Server | Required for live AI requests; use your own secret | Server-side Gemini authentication |
| `GEMINI_MODEL` | Server | `gemini-2.5-flash` | Gemini model |
| `PRIVATE_UPLOAD_DIR` | Server | `../private-uploads` | Writable private directory for original files |
| `MAX_UPLOAD_MB` | Server | `10` | Maximum upload size |
| `MAX_PDF_PAGES` | Server | `5` | Maximum pages rendered from an uploaded PDF |
| `COOKIE_SECURE` | Server | `false` in the example | Force secure guest cookies; production mode enables them automatically |
| `CORS_ORIGIN` | Server | `http://localhost:5173` | Allowed browser origin(s); comma-separated values are supported |
| `VITE_API_BASE_URL` | Client | `http://localhost:3000/api` | Development API URL; production uses same-origin `/api` |

## 4. AI and LLM Approach

Gemini receives each uploaded image page, or each PDF page rendered to an image, with instructions to transcribe legible text while preserving labels, line breaks, table context, and printed date wording. A second Gemini request receives the page transcriptions and returns structured licence fields, vehicle classes, other labelled details, and page-numbered evidence in a JSON schema.

The server validates the extraction with Zod and checks that evidence excerpts occur verbatim on the cited page and support the extracted value. Missing or unreadable values remain blank; unsupported evidence is discarded. Dates are normalized only when valid and unambiguous. Uncertain or invalid dates are cleared and flagged for review.

For Q&A, the server splits original transcriptions into page-numbered chunks. Short documents (up to eight chunks and 12,000 characters) are kept whole; otherwise, keyword/synonym scoring selects up to eight relevant chunks, within the 12,000-character context limit. Gemini returns a structured answer and citations. The server checks that each citation excerpt appears in retrieved text and that meaningful answer tokens are supported by the cited excerpts. Where no supported answer is found, the app returns: “I couldn't find that information in the uploaded document.” It does not substitute reviewer edits: chat is grounded in the original page transcription.

## 5. Key Technical Decisions

- **Guest access:** A random opaque, `HttpOnly`, `SameSite=Strict` cookie identifies a guest session; there are no user accounts. Each document is bound to that session, and document routes (including the original-file route) check ownership.
- **Private originals:** Uploads are verified by file signature, assigned random server filenames, and stored outside the static frontend directory. The private file supports preview, retry, and document reprocessing; the database stores its metadata and storage name.
- **Separate review data:** User corrections are persisted separately from the original Gemini extraction and evidence, so the source remains available for comparison. Exports contain the saved reviewed values.
- **Grounded retrieval:** Q&A uses original page transcriptions with citation checks rather than trusting unsupported model answers or reviewer-edited form values.
- **General workflow:** The supplied driving licences were used as test samples for a general driving-licence workflow; extraction is not presented as a workflow hardcoded to one sample.

## 6. Known Limitations

- **Reading quality:** Results depend on image clarity, orientation, legibility, and layout. Blurry, obscured, unfamiliar, or incomplete documents can produce blank or partial extraction; review the populated fields against the original.
- **Dates:** Ambiguous or invalid extracted dates are cleared and flagged. Confirm the printed date before saving a correction.
- **Formats and size:** Only JPEG, PNG, WebP, and PDF are accepted. Uploads are limited to 10 MB by default; PDFs are limited to five pages by default. These limits can be changed with the server environment variables.
- **Guest persistence:** The guest cookie lasts 30 days, while the active document ID is stored per browser tab. There is no account-based or cross-device recovery; losing the guest cookie can make that session’s documents inaccessible.
- **Rate limits and provider availability:** Uploads are limited to eight per client IP per 15 minutes and chat to 12 questions per client IP per minute. Gemini requests retry temporary provider failures (including rate limiting) up to three attempts; if the provider remains unavailable, the server reports an AI service error.
- **Deployment storage:** MongoDB and the private upload directory must be available to the server. Keep the upload directory writable and persistent; ephemeral or missing storage can prevent original-file preview and retry. HTTPS deployments should use secure cookies.
- **No hosted instance:** This repository contains no configured public deployment URL; the setup above runs locally.

## 7. AI Development Tools Used

- **ChatGPT:** Used for planning and drafting implementation prompts.
- **GitHub Copilot:** Used to generate and refine code.
- **Gemini:** The application's runtime AI provider for document transcription, extraction, and Q&A; it is not listed as a development tool.

## Verification

- `npm --prefix server test` — passed, 15 tests.
- `npm run build` — passed; generated the production frontend in `server/client-dist`.
- Tests use mocked Gemini responses; no live Gemini request or MongoDB-backed deployment was verified.
