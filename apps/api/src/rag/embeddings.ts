import { numericEnv } from './config.js';
import { openAI } from './clients.js';

const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL?.trim() || 'text-embedding-3-small';
const BATCH_SIZE = 64;

export type EmbeddingResult = {
  vectors: number[][];
  tokens: number;
};

export async function embedTexts(texts: string[]): Promise<EmbeddingResult> {
  if (texts.length === 0) return { vectors: [], tokens: 0 };

  const vectors: number[][] = [];
  let tokens = 0;
  for (let offset = 0; offset < texts.length; offset += BATCH_SIZE) {
    const response = await openAI().embeddings.create({
      model: EMBEDDING_MODEL,
      input: texts.slice(offset, offset + BATCH_SIZE),
    });
    tokens += response.usage?.prompt_tokens ?? 0;
    vectors.push(...response.data.sort((left, right) => left.index - right.index).map(({ embedding }) => embedding));
  }

  if (vectors.length !== texts.length) {
    throw new Error('Embedding provider returned an incomplete vector batch');
  }
  return { vectors, tokens };
}

export function embeddingCost(tokens: number): number {
  return (tokens / 1_000_000) * numericEnv('EMBEDDING_USD_PER_1M_TOKENS', 0.02);
}
