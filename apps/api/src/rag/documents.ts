import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { PDFParse } from 'pdf-parse';
import { performance } from 'node:perf_hooks';
import { HttpError } from '../http-error.js';
import { index } from './clients.js';
import { numericEnv, namespace } from './config.js';
import { chunkText } from './chunking.js';
import { embedTexts, embeddingCost } from './embeddings.js';
import type { ChunkMetadata } from './types.js';

export type DocumentInput = {
  fileName: string;
  text: string;
  chunkSize: number;
  overlap: number;
};

export type DocumentSummary = {
  id: string;
  fileName: string;
  chunkCount: number;
  createdAt: string;
};

export async function extractPdf(buffer: Buffer): Promise<string> {
  if (buffer.length < 5 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new HttpError('The uploaded file is not a valid PDF', 400);
  }
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return result.text;
  } finally {
    await parser.destroy();
  }
}

export async function ingestDocument(input: DocumentInput) {
  const startedAt = performance.now();
  const chunks = chunkText(input.text, {
    chunkSize: input.chunkSize,
    overlap: input.overlap,
  });
  if (chunks.length === 0) throw new HttpError('The document contains no extractable text', 400);
  if (chunks.length > 500) {
    throw new HttpError('This document creates more than 500 chunks; increase chunk size or split the document', 413);
  }

  const vectorIndex = index();
  const { vectors, tokens } = await embedTexts(chunks);
  const documentId = randomUUID();
  const createdAt = new Date().toISOString();
  const fileName = path.basename(input.fileName.replace(/\\/g, '/')).slice(0, 200);
  const records = vectors.map((values, chunkIndex) => ({
    id: `chunk:${documentId}:${chunkIndex}`,
    values,
    metadata: {
      recordType: 'chunk',
      documentId,
      fileName,
      chunkIndex,
      text: chunks[chunkIndex],
      createdAt,
    } satisfies ChunkMetadata,
  }));
  const documentRecord = {
    id: `doc:${documentId}`,
    values: vectors[0],
    metadata: {
      recordType: 'document',
      documentId,
      fileName,
      chunkCount: chunks.length,
      createdAt,
    } satisfies ChunkMetadata,
  };

  await vectorIndex.upsert({
    records: [documentRecord, ...records],
    namespace: namespace(),
  });

  return {
    document: { id: documentId, fileName, chunkCount: chunks.length, createdAt },
    usage: {
      embeddingTokens: tokens,
      estimatedCostUsd: embeddingCost(tokens),
      processingMs: Math.round(performance.now() - startedAt),
    },
  };
}

export async function listDocuments(): Promise<DocumentSummary[]> {
  const vectorIndex = index();
  const documents: DocumentSummary[] = [];
  let paginationToken: string | undefined;

  do {
    const page = await vectorIndex.listPaginated({
      prefix: 'doc:',
      limit: 100,
      namespace: namespace(),
      ...(paginationToken ? { paginationToken } : {}),
    });
    const ids = (page.vectors ?? []).flatMap(({ id }) => id ? [id] : []);
    if (ids.length > 0) {
      const response = await vectorIndex.fetch({ ids, namespace: namespace() });
      for (const record of Object.values(response.records)) {
        const metadata = record.metadata;
        if (
          metadata?.recordType === 'document' &&
          typeof metadata.documentId === 'string' &&
          typeof metadata.fileName === 'string' &&
          typeof metadata.chunkCount === 'number' &&
          typeof metadata.createdAt === 'string'
        ) {
          documents.push({
            id: metadata.documentId,
            fileName: metadata.fileName,
            chunkCount: metadata.chunkCount,
            createdAt: metadata.createdAt,
          });
        }
      }
    }
    paginationToken = page.pagination?.next;
  } while (paginationToken);

  return documents.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function deleteDocument(documentId: string): Promise<void> {
  const vectorIndex = index();
  const chunkIds: string[] = [];
  let paginationToken: string | undefined;

  do {
    const page = await vectorIndex.listPaginated({
      prefix: `chunk:${documentId}:`,
      limit: 100,
      namespace: namespace(),
      ...(paginationToken ? { paginationToken } : {}),
    });
    const ids = (page.vectors ?? []).flatMap(({ id }) => id ? [id] : []);
    chunkIds.push(...ids);
    paginationToken = page.pagination?.next;
  } while (paginationToken);

  for (let offset = 0; offset < chunkIds.length; offset += 1000) {
    await vectorIndex.deleteMany({
      ids: chunkIds.slice(offset, offset + 1000),
      namespace: namespace(),
    });
  }
  await vectorIndex.deleteOne({ id: `doc:${documentId}`, namespace: namespace() });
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
