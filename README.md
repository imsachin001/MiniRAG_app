# KnowledgeBase AI

KnowledgeBase AI is a step-by-step mini RAG application built with React, Vite, TypeScript, Express, Pinecone, OpenAI embeddings, and Cohere reranking.

## Current features

- React + Vite interface and Express API
- PDF, TXT, Markdown, and pasted-text ingestion
- Configurable character-based chunking with overlap
- OpenAI embeddings stored with document and chunk metadata in Pinecone
- Pinecone similarity retrieval, Cohere `rerank-v5.0-fast` reranking, and cited LLM answers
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

Create a Pinecone dense vector index with 1536 dimensions and cosine similarity for `text-embedding-3-small`. The LLM endpoint uses OpenAI chat completions by default; for an OpenAI-compatible provider, set `LLM_PROVIDER=openai-compatible`, `LLM_API_KEY`, `LLM_BASE_URL`, and `LLM_MODEL`. Configure cost-rate environment variables to match your provider's current prices; displayed costs are estimates, not billing data.

## Workspace commands

- `npm run dev` — start both applications
- `npm run build` — build each workspace
- `npm run typecheck` — type-check each workspace

## Environment configuration

See `.env.example` for required API keys, model names, chunk defaults, Pinecone namespace, and estimated token prices. `OPENAI_API_KEY`, `PINECONE_API_KEY`, `PINECONE_INDEX`, and `COHERE_API_KEY` are required for RAG operations; the API health endpoint works without them.
