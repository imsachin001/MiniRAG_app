# KnowledgeBase AI

KnowledgeBase AI is a step-by-step mini RAG application built with React, Vite, TypeScript, Express, Pinecone integrated embeddings, and Cohere reranking.

## Current features

- React + Vite interface and Express API
- PDF, TXT, Markdown, and pasted-text ingestion
- Configurable character-based chunking with overlap
- Pinecone document API with schema-integrated `text-embedding-3-small` embeddings and chunk metadata
- Pinecone similarity retrieval, Cohere `rerank-v5.0-fast` reranking, and cited LLM answers
- Clickable citations open a source inspector with document name, PDF page, chunk, and reranker-highlighted passage
- Chronological, in-memory conversations with a New chat action and recent-turn context for follow-up questions; every question performs fresh retrieval and reranking, and prior AI answers are never used as evidence
- Supporting snippets, request timings, token counts, and configurable approximate cost rates
- Root npm workspaces — one install, development, build, and typecheck commands

## Requirements

- Node.js 22.18 or newer
- npm 10 or newer

## Run locally

1. Copy `.env.example` to `.env` and configure the provider credentials.
2. Install dependencies with `npm install`.
3. Start the frontend and API with `npm run dev`.
4. Open the Vite URL printed in the terminal (typically http://localhost:5173).

The API health endpoint is available at http://localhost:3001/api/health. Provider keys remain server-side and must never be added to the frontend.

The API loads configuration from the repository-root `.env` file when started from the npm workspace scripts.

Create a Pinecone document index with `chunk_text` configured for integrated `text-embedding-3-small` embeddings at 1536 dimensions and cosine similarity. The app uses the Pinecone Documents API, so the schema must also include the `title` string field. Chat generation uses Groq by default through its OpenAI-compatible API endpoint (`https://api.groq.com/openai/v1`). Set `GROQ_API_KEY` and choose a model available to your Groq account with `LLM_MODEL` (the example uses `openai/gpt-oss-20b`). OpenAI credentials are not needed for embeddings because Pinecone handles them using the index's integrated embedding configuration. To use another chat provider, set `LLM_PROVIDER=openai` or `LLM_PROVIDER=openai-compatible`; the latter also requires `LLM_API_KEY`, `LLM_BASE_URL`, and `LLM_MODEL`. Configure cost-rate environment variables to match your provider's current prices; displayed costs are estimates, not billing data.

## Workspace commands

- `npm run dev` — start both applications
- `npm run build` — build each workspace
- `npm run typecheck` — type-check each workspace

## Environment configuration

See `.env.example` for required API keys, model names, chunk defaults, Pinecone namespace, and estimated token prices. `GROQ_API_KEY`, `PINECONE_API_KEY`, `PINECONE_INDEX`, and `COHERE_API_KEY` are required for the default RAG configuration; `OPENAI_API_KEY` is only required when selecting OpenAI as the chat LLM. The API health endpoint works without provider keys.
