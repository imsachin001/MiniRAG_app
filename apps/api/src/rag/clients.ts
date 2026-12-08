import OpenAI from 'openai';
import { Pinecone, type Index } from '@pinecone-database/pinecone';
import { requiredEnv } from './config.js';
import type { ChunkMetadata } from './types.js';

let openAIClient: OpenAI | undefined;
let languageModelClient: OpenAI | undefined;
let pineconeIndex: Index<ChunkMetadata> | undefined;

export function openAI(): OpenAI {
  if (!openAIClient) {
    openAIClient = new OpenAI({
      apiKey: requiredEnv('OPENAI_API_KEY'),
    });
  }
  return openAIClient;
}

export function llmClient(): OpenAI {
  if (languageModelClient) return languageModelClient;
  const provider = process.env.LLM_PROVIDER?.trim() || 'openai';
  if (provider !== 'openai' && provider !== 'openai-compatible') {
    throw new Error('LLM_PROVIDER must be openai or openai-compatible');
  }
  const apiKey = process.env.LLM_API_KEY?.trim() || requiredEnv('OPENAI_API_KEY');
  const baseURL = process.env.LLM_BASE_URL?.trim();
  languageModelClient = new OpenAI({
    apiKey,
    ...(baseURL ? { baseURL } : {}),
  });
  return languageModelClient;
}

export function index(): Index<ChunkMetadata> {
  if (!pineconeIndex) {
    const client = new Pinecone({ apiKey: requiredEnv('PINECONE_API_KEY') });
    pineconeIndex = client.index<ChunkMetadata>({ name: requiredEnv('PINECONE_INDEX') });
  }
  return pineconeIndex;
}
