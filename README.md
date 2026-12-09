# KnowledgeBase AI

KnowledgeBase AI is a small, full-stack Retrieval-Augmented Generation (RAG) application built for an AI Engineer internship assessment. It lets a user add documents to a searchable knowledge base, ask questions about those documents, and inspect the retrieved evidence behind each answer.

The application uses a React and Vite frontend, a Node.js and Express API, Pinecone's document API with integrated embeddings, Cohere reranking, and a configurable chat LLM. Groq is the default chat provider.

## Contents

- [Features](#features)
- [Architecture and request flow](#architecture-and-request-flow)
- [Technology](#technology)
- [Requirements](#requirements)
- [Setup](#setup)
- [Configuration](#configuration)
- [Using the application](#using-the-application)
- [API endpoints](#api-endpoints)
- [Development and tests](#development-and-tests)
- [Project structure](#project-structure)
- [Security and limitations](#security-and-limitations)

## Features

- Add PDF, TXT, and Markdown files, or paste text directly.
- Extract document text and split it into configurable, overlapping character-based chunks.
- Preserve PDF page numbers and attach document, page, and chunk metadata to stored chunks.
- Generate embeddings through Pinecone's integrated `text-embedding-3-small` configuration.
- Search the configured Pinecone namespace, rerank matches with Cohere, and generate answers with the selected LLM.
- Render Markdown answers with inline citations, supporting snippets, per-answer timing and usage metrics, and approximate cost estimates.
- Open a source inspector from a citation or source card to view the document, page (when available), chunk, and relevant passage.
- Keep multiple questions and answers in chronological order in the current browser session. Start a fresh conversation with **New chat**; no chat history is persisted.
- Use up to three recent completed turns to help interpret follow-up questions. Each new question still performs fresh retrieval and reranking. Previous AI answers are context only and are not treated as source evidence.

## Architecture and request flow

```mermaid
flowchart TD
    UI[React + Vite UI] --> API[Express API]
    UI -->|Upload or pasted text| API
    API --> EXTRACT[Extract text and PDF pages]
    EXTRACT --> CHUNK[Chunk text with overlap]
    CHUNK -->|Documents API upsert| PC[Pinecone integrated embeddings and storage]
    UI -->|Question and recent conversation context| API
    API -->|Fresh semantic search| PC
    PC --> RERANK[Cohere reranking]
    RERANK -->|Top source chunks| LLM[Configured chat LLM]
    LLM -->|Grounded answer and citations| API
    API --> UI
```

### Ingestion

1. The API accepts a PDF, TXT, Markdown file, or pasted text.
2. PDFs are extracted page by page. TXT and Markdown files must be valid UTF-8.
3. Text is normalized and split into character-based chunks. The chunker prefers whitespace boundaries where possible and applies the configured overlap.
4. Chunks are written to the selected Pinecone namespace through the Pinecone Documents API. Pinecone creates embeddings using the index's integrated embedding configuration.
5. Chunk records include the document ID, filename, chunk index/count, creation time, and PDF page number when applicable.

Uploads are limited to 10 MB per file and 500 chunks per document. The application uploads chunks to Pinecone in batches.

### Question answering

For each question, the API:

1. Combines the current question with up to two recent user questions for retrieval context.
2. Performs a new semantic search against Pinecone; it does not reuse previous search results.
3. Sends the fresh matches and contextualized query to Cohere for reranking.
4. Sends the current question, limited conversation history, and reranked document excerpts to the configured LLM.
5. Returns the answer, citations, supporting chunks, timings, token counts, and estimated cost.

Previous assistant messages may help the LLM resolve references such as “it” or “that approach.” They are explicitly treated as unverified conversation context, not as evidence. Factual answers must be grounded in the freshly retrieved document excerpts.

## Technology

| Area | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, `react-markdown`, `remark-gfm` |
| API | Node.js, TypeScript, Express |
| Document storage and semantic search | Pinecone Documents API |
| Embeddings | Pinecone integrated `text-embedding-3-small` |
| Reranking | Cohere `rerank-v5.0-fast` |
| Chat completion | Groq by default; OpenAI or another OpenAI-compatible provider can be configured |
| PDF extraction | `pdf-parse` |

## Requirements

- Node.js 22.18 or newer
- npm 10 or newer
- A Pinecone account and a compatible document index
- A Cohere API key for reranking
- A Groq API key by default, or credentials for another supported chat provider

The API health endpoint can run without provider credentials, but document and chat operations require their respective configured services.

## Setup

### 1. Create a Pinecone index

Create a Pinecone index that supports the **Documents API** and integrated embeddings. Configure:

- The `chunk_text` field to use integrated `text-embedding-3-small` embeddings.
- The embedding dimension to 1536 and the similarity metric to cosine.
- A string `title` field, as required by the application's document schema.

Use the index name in `PINECONE_INDEX`. The application uses the configured namespace (default `knowledgebase`) for listing, searching, upserting, and deleting document chunks. A vector-only index is not compatible with this implementation.

### 2. Configure environment variables

Copy the example file to the repository root `.env` and add your own credentials:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

If `.env` already exists, update it without overwriting existing credentials. Do not commit `.env` or paste provider credentials into source code. The API loads the repository-root `.env` when started from the workspace scripts.

### 3. Install dependencies

From the repository root:

```powershell
npm install
```

### 4. Start the application

```powershell
npm run dev
```

The root development command starts the API, waits for its health endpoint to respond, and then starts Vite. Open the Vite URL printed in the terminal, usually <http://localhost:5173>. The API listens on port 3001 by default.

## Configuration

See [.env.example](./.env.example) for the complete template. The most important settings are:

| Variable | Purpose |
| --- | --- |
| `PORT` | API port; defaults to `3001`. |
| `CORS_ORIGIN` | Allowed frontend origin; defaults to `http://localhost:5173`. |
| `PINECONE_API_KEY` | Required Pinecone API key. |
| `PINECONE_INDEX` | Required name of the compatible Pinecone document index. |
| `PINECONE_NAMESPACE` | Namespace for document chunks; defaults to `knowledgebase`. |
| `COHERE_API_KEY` | Required Cohere key for reranking. |
| `COHERE_RERANK_MODEL` | Reranker model; defaults to `rerank-v5.0-fast`. |
| `LLM_PROVIDER` | Chat provider: `groq` (default), `openai`, or `openai-compatible`. |
| `GROQ_API_KEY` | Groq key for the default provider. When using Groq, `LLM_API_KEY` can be used as a fallback. |
| `LLM_API_KEY` | Key for a compatible provider; if omitted for `openai` or `openai-compatible`, the API falls back to `OPENAI_API_KEY`. |
| `LLM_BASE_URL` | Optional compatible API base URL. Groq defaults to `https://api.groq.com/openai/v1`. |
| `LLM_MODEL` | Chat model name. The default is `openai/gpt-oss-20b`; choose a model available to the configured provider. |
| `OPENAI_API_KEY` | Used when OpenAI is selected and `LLM_API_KEY` is not set. It is not required for embeddings. |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | API fallback chunk settings for requests that omit those values. The UI starts at 1000 characters and 150 characters of overlap; these can be changed in the document view. |
| `EMBEDDING_USD_PER_1M_TOKENS` | Rate used for approximate embedding cost. |
| `COHERE_RERANK_USD_PER_1M_TOKENS` | Rate used for approximate reranking cost. |
| `LLM_INPUT_USD_PER_1M_TOKENS` / `LLM_OUTPUT_USD_PER_1M_TOKENS` | Rates used for approximate chat input/output cost. |

Cost rates in `.env.example` are example values. Update them to match the current pricing for your providers. The app reports estimates, not provider billing data.

To use OpenAI, set `LLM_PROVIDER=openai` and configure `OPENAI_API_KEY` (or `LLM_API_KEY`) and `LLM_MODEL`. For another OpenAI-compatible service, set `LLM_PROVIDER=openai-compatible`, `LLM_BASE_URL`, `LLM_MODEL`, and the appropriate key. Embeddings continue to come from Pinecone's integrated model.

## Using the application

### Add documents

1. Open **Documents**.
2. Upload a PDF, TXT, or Markdown file, or choose **Paste text**.
3. Set the chunk size and overlap before ingestion if the defaults are not suitable.
4. Wait for indexing to complete. The document list shows the number of indexed chunks.

Chunk size must be from 100 to 5000 characters; overlap must be non-negative and smaller than the chunk size. A single document may create up to 500 chunks.

### Ask questions and inspect sources

1. Open **Ask questions** and enter a question about the indexed sources.
2. Adjust retrieval top-K (1–30) and rerank top-N (1–10) if needed. Defaults are 12 and 5.
3. Read the grounded answer and its inline citations. Each answer retains its own supporting snippets and processing metrics.
4. Select a citation or **Inspect source** to view the source chunk and the relevant passage. PDF page numbers appear when available.
5. Continue asking follow-up questions; recent completed turns are kept in React state for the current page session. **New chat** clears the current conversation. Reloading the page clears chat messages; indexed documents remain in Pinecone.

If no matching chunks are found, the API returns a message indicating that the knowledge base did not contain supporting information.

## API endpoints

The Vite development server proxies `/api` requests to the API at `http://localhost:3001`.

### Deploying the frontend on Vercel and the API on Render

The local Vite proxy is not used by Vercel's production static build. Configure the Vercel project with root directory `apps/web`, framework preset **Vite**, build command `npm run build`, and output directory `dist`. Leave the install command at its default so Vercel can detect the repository's npm workspace and root lockfile.

Set this environment variable in the Vercel project before deploying or redeploying:

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | The Render API's public origin, for example `https://your-api.onrender.com` (no trailing slash and no `/api` suffix). |

Set `CORS_ORIGIN` in the Render service to the exact production Vercel origin, for example `https://your-app.vercel.app` (no path or trailing slash). Keep Pinecone, Cohere, and LLM API keys in Render's environment settings; they are server-side secrets and do not belong in Vercel's frontend environment. Vite embeds `VITE_*` values into the frontend build, so only use this variable for the public API origin.

Verify the API deployment directly by opening `https://your-api.onrender.com/api/health`; it should return JSON with `"status":"ok"`. Then reload the Vercel app and confirm its API status is connected and that documents load. The frontend calls the Render API directly, so the browser's network request should go to that Render origin rather than the Vercel origin.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Health check. |
| `GET` | `/api/documents` | List indexed documents in the configured namespace. |
| `POST` | `/api/documents` | Ingest one uploaded file or pasted text. Supports multipart form data and JSON text input. |
| `DELETE` | `/api/documents/:id` | Delete a document's chunks by document UUID. |
| `POST` | `/api/chat` | Retrieve, rerank, and answer a question. |

`POST /api/documents` accepts a single `file` upload or `text` and optional `fileName`, along with optional `chunkSize` and `overlap` values. Uploads are limited to 10 MB.

On success, ingestion returns a `document` summary and `usage` data containing embedding tokens, approximate embedding cost, and processing time. Deleting a document removes all chunk records with that document ID from the configured namespace and returns HTTP 204.

`POST /api/chat` accepts JSON with:

```json
{
  "query": "What does the document say about ...?",
  "topK": 12,
  "topN": 5,
  "history": [
    { "role": "user", "content": "A previous question" },
    { "role": "assistant", "content": "A previous answer" }
  ]
}
```

`topK`, `topN`, and `history` are optional. `query` must contain 1–2000 characters; `topK` must be 1–30 and `topN` 1–10. History is limited to six messages (three user/assistant turns), with each message limited to 6000 characters. An omitted history defaults to an empty array. The UI sends only the last three completed turns.

The chat endpoint returns an `answer`, a `sources` array, `timings`, and `usage` data. A source includes its citation number, filename, chunk index, text snippet, relevance score, optional reranker-selected `relevantPassage`, and PDF page number when available. Timings report Pinecone search, reranking, LLM generation, and total request time. Usage reports embedding, reranking, and LLM token counts plus estimated cost.

## Acceptance criteria and evaluation

### Five-question evaluation against the assessment corpus

This evaluation uses the indexed assessment source `Unit 1 - part 2.pdf`, not this README. The deployed UI scored 4/5 before the response-guidance fix because its fifth answer added claims about security and performance that were not supported by the standardization excerpts. After tightening the API's grounding instructions, I reran all five questions against the same indexed assessment documents through the local API on 2026-12-09 with retrieve top-K 12 and rerank top-N 5. Page numbers below are the document metadata shown in the application's supporting-source cards and source inspector.

| # | Question | Expected answer | Expected evidence | Observed result |
| --- | --- | --- | --- | --- |
| 1 | What are the types of transmission media? | Guided (wired/bounded) and wireless (unguided). | Page 13; examples are also shown on pages 14 and 28. | Pass. Both categories were named and cited to relevant excerpts, including page 13. |
| 2 | What is guided transmission? | Signals are directed and confined to a narrow path using physical links; it is also called wired or bounded transmission. | Page 13. | Pass. The definition was cited to page 13. |
| 3 | How does fiber-optic cable transmit data? | It uses light to carry data through an optical fiber; the core and cladding guide the light. | Pages 22-23. | Pass. The answer described light transmission and the core/cladding, citing both pages. |
| 4 | What are the disadvantages of coaxial cable? | It is thick and bulky, difficult to install, and expensive. | Page 22; page 28 also notes disruption from a single cable failure. | Pass. The listed disadvantages were supported by pages 22 and 28. |
| 5 | What is the purpose of network standardization? | Common rules and formats let different devices communicate and interoperate. | Pages 38-39. | Pass after the prompt fix. The answer stayed on the standardization question and cited the protocol and formatting excerpts on pages 38-39. |

#### Results from this run

| Metric | Result |
| --- | --- |
| QA pairs tested | 5 |
| Queries with relevant expected evidence in the top 5 | 5/5 |
| Grounded answers | 5/5 |
| Queries with a correct citation for the expected answer | 5/5 |
| Responses with all substantive claims and citations relevant | 5/5 |
| Success rate | 5/5 (100%) |
| Mean end-to-end time reported by the API | Approximately 2.4 seconds per answer |
| Approximate cost reported by the API | Approximately $0.0014 total, or $0.00028 per answer |

A case passes only when the expected answer is supported by retrieved evidence, its citation points to that evidence, and the response does not add material unsupported claims. The post-fix local API run passed all five cases. The fix has not yet been redeployed, so this 5/5 result must not be presented as a post-fix production result until the same questions are rerun in the deployed UI. This is one regression run, not a statistically reliable quality estimate. Precision@5 and recall@5 are not reported because a complete set of relevant chunks has not been annotated for each question. Repeat this evaluation after prompt, model, or retrieval changes; the model's wording and measured latency/cost can vary between runs.

### Acceptance checklist

- [x] Deploy the app and add the public application URL below.
- [x] Open the deployed URL and confirm that the first screen loads without browser-console errors.
- [ ] Redeploy the updated API grounding prompt, then rerun the five questions in the deployed UI and confirm the 5/5 result, retrieved snippets, citations, and source inspection.
- [x] Local build, typecheck, and API unit tests pass; these do not replace the live acceptance checks above.

## Submission checklist

- **Live application:** [KnowledgeBase AI](https://knowledgebase-ai-project.vercel.app/)
- **GitHub repository:** [imsachin001/MiniRAG_app](https://github.com/imsachin001/MiniRAG_app) — confirm the repository is public before submitting.
- **Resume:** [View resume (Google Drive)](https://drive.google.com/file/d/1JhZ2q01gsK2AvkLX9rGBqb3FYty_r2Xv/view?usp=sharing)

## Development and tests

From the repository root:

```powershell
npm run build
npm run typecheck
npm test --workspace @knowledgebase/api
```

The API test suite covers chunking, PDF extraction, conversation-history limits, and contextual retrieval-query construction.

To run a workspace separately:

```powershell
# API only
npm run dev --workspace @knowledgebase/api

# Frontend only (start the API first)
npm run dev --workspace @knowledgebase/web
```

For a production build, run `npm run build`. The API build output is in `apps/api/dist`; Vite's output is in `apps/web/dist`. The API can be started from its workspace with `npm start --workspace @knowledgebase/api` after building.

## Project structure

```text
apps/
  api/
    src/
      index.ts                 Express routes, middleware, and error handling
      rag/
        chunking.ts            Text chunking and page-aware chunking
        chunking.test.ts       Chunking, PDF extraction, and reranker-span tests
        documents.ts           PDF extraction and Pinecone document operations
        query.ts               Retrieval, reranking, answer generation, and metrics
        conversation.ts        Conversation validation and retrieval context
        conversation.test.ts   Conversation validation and retrieval-context tests
        clients.ts             Pinecone and LLM client configuration
        config.ts              Environment configuration helpers
        relevant-passage.ts    Reranker span selection for source inspection
  web/
    src/
      App.tsx                  Document management, chat, citations, and source panel
      main.tsx                 React application entry point
      style.css                Application styling
    vite.config.ts             Vite setup and API proxy
scripts/
  wait-for-api.mjs             Waits for API health before starting Vite
.env.example                   Environment variable template
package.json                   Root workspace and development scripts
```

## Remarks, limitations, and next steps

- Keep all API keys in the server-side root `.env`; never expose them through frontend environment variables or commit them.
- This assessment app has no authentication or authorization. Do not expose it to untrusted networks without adding appropriate access controls.
- Documents and chunks are stored in the configured Pinecone namespace. Chat conversations are kept only in browser React state and are not stored in a database or sent to a chat-history endpoint.
- The LLM is instructed to ground factual claims in freshly retrieved document excerpts. RAG improves traceability but does not guarantee that generated answers are correct; verify important claims against the cited source.
- Chunk size and overlap are measured in characters, not tokens. Retrieval and answer quality depend on the source documents and the chosen chunking, top-K, and rerank top-N settings.
- PDF extraction handles embedded text; scanned pages that require OCR are not converted to text by the current ingestion flow.
- Responses are not streamed. The UI shows a loading state until the complete answer is returned.
- Usage and cost figures are approximate and depend on provider response data and the configured rates.
- Useful next steps for a production deployment include authentication, a corpus-specific automated retrieval evaluation set, OCR for scanned PDFs, and streaming responses.
