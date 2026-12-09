import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRetrievalQuery, conversationHistorySchema } from './conversation.js';

test('defaults missing history for standalone questions', () => {
  assert.deepEqual(conversationHistorySchema.parse(undefined), []);
});

test('limits conversation context to recent user questions for fresh retrieval', () => {
  const history = conversationHistorySchema.parse([
    { role: 'user', content: 'first topic' },
    { role: 'assistant', content: 'unverified response' },
    { role: 'user', content: 'second topic' },
    { role: 'assistant', content: 'another unverified response' },
    { role: 'user', content: 'third topic' },
  ]);

  assert.equal(buildRetrievalQuery('follow-up question', history), 'second topic\nthird topic\nfollow-up question');
});

test('rejects excessive or oversized conversation history', () => {
  assert.throws(() => conversationHistorySchema.parse(
    Array.from({ length: 7 }, () => ({ role: 'user', content: 'question' })),
  ));
  assert.throws(() => conversationHistorySchema.parse([
    { role: 'assistant', content: 'x'.repeat(6001) },
  ]));
});
