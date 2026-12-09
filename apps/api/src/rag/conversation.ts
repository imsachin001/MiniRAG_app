import { z } from 'zod';

export const conversationHistorySchema = z.array(z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(6000),
})).max(6).default([]);

export type ConversationTurn = z.infer<typeof conversationHistorySchema>[number];

export function buildRetrievalQuery(query: string, history: ConversationTurn[]): string {
  const recentQuestions = history
    .filter(({ role }) => role === 'user')
    .slice(-2)
    .map(({ content }) => content);
  return [...recentQuestions, query].join('\n');
}
