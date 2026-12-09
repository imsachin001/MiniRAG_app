import cors from 'cors';
import { config as loadEnv } from 'dotenv';
import express from 'express';
import multer from 'multer';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { HttpError } from './http-error.js';
import { documentSettings, extractPdf, ingestDocument, listDocuments, deleteDocument } from './rag/documents.js';
import { answerQuery } from './rag/query.js';

loadEnv({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });

const app = express();
const port = Number(process.env.PORT ?? 3001);
const allowedOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

app.use(cors({ origin: allowedOrigin }));
app.use(express.json({ limit: '3mb' }));

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', service: 'knowledgebase-api' });
});

app.get('/api/documents', async (_request, response) => {
  response.json({ documents: await listDocuments() });
});

app.post('/api/documents', upload.single('file'), async (request, response) => {
  const settings = documentSettings(request.body);
  let text: string;
  let pages: Awaited<ReturnType<typeof extractPdf>> | undefined;
  let fileName: string;

  if (request.file) {
    fileName = request.file.originalname;
    const extension = fileName.toLowerCase().split('.').pop();
    if (extension === 'pdf') {
      pages = await extractPdf(request.file.buffer);
      text = pages.map(({ text: pageText }) => pageText).join('\n');
    } else if (extension === 'txt' || extension === 'md') {
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(request.file.buffer);
      } catch {
        response.status(400).json({ error: 'The text file must use UTF-8 encoding' });
        return;
      }
    } else {
      response.status(400).json({ error: 'Only PDF, TXT, and Markdown files are supported' });
      return;
    }
  } else if (typeof request.body.text === 'string') {
    text = request.body.text;
    fileName = typeof request.body.fileName === 'string' ? request.body.fileName : 'Pasted text';
  } else {
    response.status(400).json({ error: 'Provide text or upload a PDF, TXT, or Markdown file' });
    return;
  }

  const result = await ingestDocument({ ...settings, fileName, text, ...(pages ? { pages } : {}) });
  response.status(201).json(result);
});

app.delete('/api/documents/:id', async (request, response) => {
  const id = request.params.id;
  if (!/^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
    response.status(400).json({ error: 'Invalid document ID' });
    return;
  }
  await deleteDocument(id);
  response.status(204).end();
});

app.post('/api/chat', async (request, response) => {
  response.json(await answerQuery(request.body));
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if (error instanceof ZodError) {
    response.status(400).json({ error: error.issues.map(({ message }) => message).join('; ') });
    return;
  }
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    response.status(413).json({ error: 'Files must be 10 MB or smaller' });
    return;
  }
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: error.message });
    return;
  }

  console.error('Request failed:', error);
  response.status(502).json({ error: 'The request could not be completed. Check API configuration and server logs.' });
});

app.listen(port, () => {
  console.log(`KnowledgeBase API listening on http://localhost:${port}`);
});
