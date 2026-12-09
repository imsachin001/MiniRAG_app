import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { PDFParse } from 'pdf-parse';
import { performance } from 'node:perf_hooks';
import { HttpError } from '../http-error.js';
import { index } from './clients.js';
import { numericEnv } from './config.js';
import { chunkPages, chunkText, type SourcePage, type TextChunk } from './chunking.js';
import type { ChunkMetadata } from './types.js';

export type DocumentInput = {
  fileName: string;
  text: string;
  pages?: SourcePage[];
  chunkSize: number;
  overlap: number;
};

export type DocumentSummary = {
  id: string;
  fileName: string;
  chunkCount: number;
  createdAt: string;
};

export async function extractPdf(buffer: Buffer): Promise<SourcePage[]> {
  if (buffer.length < 5 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new HttpError('The uploaded file is not a valid PDF', 400);
  }
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return result.pages.map(({ num, text }) => ({ pageNumber: num, text }));
  } finally {
    await parser.destroy();
  }
}

export async function ingestDocument(input: DocumentInput) {
  const startedAt = performance.now();
  const chunkOptions = { chunkSize: input.chunkSize, overlap: input.overlap };
  const chunks: TextChunk[] = input.pages
    ? chunkPages(input.pages, chunkOptions)
    : chunkText(input.text, chunkOptions).map((text) => ({ text }));
  if (chunks.length === 0) throw new HttpError('The document contains no extractable text', 400);
  if (chunks.length > 500) {
    throw new HttpError('This document creates more than 500 chunks; increase chunk size or split the document', 413);
  }

  const documentIndex = index();
  const documentId = randomUUID();
  const createdAt = new Date().toISOString();
  const fileName = path.basename(input.fileName.replace(/\\/g, '/')).slice(0, 200);
  let embeddingTokens = 0;
  for (let offset = 0; offset < chunks.length; offset += 32) {
    const documents = chunks.slice(offset, offset + 32).map(({ text, pageNumber }, batchIndex) => {
      const chunkIndex = offset + batchIndex;
      return {
        _id: `chunk:${documentId}:${chunkIndex}`,
        title: fileName,
        chunk_text: text,
        recordType: 'chunk',
        documentId,
        fileName,
        chunkIndex,
        chunkCount: chunks.length,
        createdAt,
        ...(pageNumber === undefined ? {} : { pageNumber }),
      } satisfies { title: string; chunk_text: string } & ChunkMetadata & { _id: string };
    });
    const upsertResult = await documentIndex.documents.upsert({ documents });
    embeddingTokens += upsertResult.usage?.embedTotalTokens ?? 0;
  }

  return {
    document: { id: documentId, fileName, chunkCount: chunks.length, createdAt },
    usage: {
      embeddingTokens,
      estimatedCostUsd: (embeddingTokens / 1_000_000) * numericEnv('EMBEDDING_USD_PER_1M_TOKENS', 0.02),
      processingMs: Math.round(performance.now() - startedAt),
    },
  };
}

export async function listDocuments(): Promise<DocumentSummary[]> {
  const documentIndex = index();
  const documentsById = new Map<string, DocumentSummary>();
  let paginationToken: string | undefined;

  do {
    const page = await documentIndex.documents.list({
      prefix: 'chunk:',
      limit: 100,
      ...(paginationToken ? { paginationToken } : {}),
    });
    const ids = page.documents.map(({ _id }) => _id);
    for (let offset = 0; offset < ids.length; offset += 100) {
      const response = await documentIndex.documents.fetch({ ids: ids.slice(offset, offset + 100) });
      for (const document of Object.values(response.documents)) {
        if (
          typeof document.documentId === 'string' &&
          typeof document.fileName === 'string' &&
          typeof document.chunkCount === 'number' &&
          typeof document.createdAt === 'string'
        ) {
          documentsById.set(document.documentId, {
            id: document.documentId,
            fileName: document.fileName,
            chunkCount: document.chunkCount,
            createdAt: document.createdAt,
          });
        }
      }
    }
    paginationToken = page.pagination?.next;
  } while (paginationToken);

  return [...documentsById.values()].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function deleteDocument(documentId: string): Promise<void> {
  const documentIndex = index();
  const chunkIds: string[] = [];
  let paginationToken: string | undefined;

  do {
    const page = await documentIndex.documents.list({
      prefix: `chunk:${documentId}:`,
      limit: 100,
      ...(paginationToken ? { paginationToken } : {}),
    });
    chunkIds.push(...page.documents.map(({ _id }) => _id));
    paginationToken = page.pagination?.next;
  } while (paginationToken);

  for (let offset = 0; offset < chunkIds.length; offset += 1000) {
    await documentIndex.documents.delete({ ids: chunkIds.slice(offset, offset + 1000) });
  }
}

export function documentSettings(body: unknown): Pick<DocumentInput, 'chunkSize' | 'overlap'> {
  const settings = typeof body === 'object' && body !== null
    ? body as { chunkSize?: unknown; overlap?: unknown }
    : {};
  const chunkSizeValue = settings.chunkSize ?? numericEnv('CHUNK_SIZE', 1000);
  const overlapValue = settings.overlap ?? numericEnv('CHUNK_OVERLAP', 150);
  const chunkSize = typeof chunkSizeValue === 'string' ? Number(chunkSizeValue) : chunkSizeValue;
  const overlap = typeof overlapValue === 'string' ? Number(overlapValue) : overlapValue;
  if (
    typeof chunkSize !== 'number' ||
    !Number.isInteger(chunkSize) ||
    chunkSize < 100 ||
    chunkSize > 5000
  ) {
    throw new HttpError('chunkSize must be an integer from 100 to 5000', 400);
  }
  if (typeof overlap !== 'number' || !Number.isInteger(overlap) || overlap < 0 || overlap >= chunkSize) {
    throw new HttpError('overlap must be a non-negative integer smaller than chunkSize', 400);
  }
  return { chunkSize, overlap };
}
