import { HttpError } from '../http-error.js';

export type ChunkOptions = {
  chunkSize: number;
  overlap: number;
};

export type SourcePage = {
  pageNumber: number;
  text: string;
};

export type TextChunk = {
  text: string;
  pageNumber?: number;
};

export function chunkText(text: string, { chunkSize, overlap }: ChunkOptions): string[] {
  if (!Number.isInteger(chunkSize) || chunkSize < 1) {
    throw new HttpError('Chunk size must be a positive integer', 400);
  }
  if (!Number.isInteger(overlap) || overlap < 0 || overlap >= chunkSize) {
    throw new HttpError('Chunk overlap must be a non-negative integer smaller than chunk size', 400);
  }

  const normalized = text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!normalized) return [];

  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + chunkSize, normalized.length);
    if (end < normalized.length) {
      const minimumBreak = start + Math.floor(chunkSize * 0.7);
      const breakAt = normalized.lastIndexOf(' ', end);
      const newlineAt = normalized.lastIndexOf('\n', end);
      const preferredBreak = Math.max(breakAt, newlineAt);
      if (preferredBreak >= minimumBreak) end = preferredBreak;
    }

    const chunk = normalized.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
}

export function chunkPages(pages: SourcePage[], options: ChunkOptions): TextChunk[] {
  return pages.flatMap(({ pageNumber, text }) =>
    chunkText(text, options).map((chunk) => ({ text: chunk, pageNumber })),
  );
}
