export type ChunkMetadata = {
  recordType: 'chunk';
  documentId: string;
  fileName: string;
  chunkIndex: number;
  chunkCount: number;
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
