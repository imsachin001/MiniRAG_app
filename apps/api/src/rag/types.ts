export type ChunkMetadata = {
  recordType: 'chunk' | 'document';
  documentId: string;
  fileName: string;
  chunkIndex?: number;
  chunkCount?: number;
  text?: string;
  createdAt: string;
};

export type RetrievedChunk = {
  id: string;
  text: string;
  documentId: string;
  fileName: string;
  chunkIndex: number;
  score: number;
  citation: number;
};
