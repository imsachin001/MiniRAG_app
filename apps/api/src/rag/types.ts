export type ChunkMetadata = {
  recordType: 'chunk';
  documentId: string;
  fileName: string;
  chunkIndex: number;
  chunkCount: number;
  createdAt: string;
  pageNumber?: number;
};

export type RetrievedChunk = {
  id: string;
  text: string;
  documentId: string;
  fileName: string;
  chunkIndex: number;
  pageNumber?: number;
  score: number;
  citation: number;
  relevantPassage?: string;
};
