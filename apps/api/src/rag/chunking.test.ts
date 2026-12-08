import assert from 'node:assert/strict';
import test from 'node:test';
import { chunkText } from './chunking.js';

test('chunks text with the requested overlap', () => {
  assert.deepEqual(
    chunkText('abcdefghij', { chunkSize: 4, overlap: 1 }),
    ['abcd', 'defg', 'ghij'],
  );
});

test('returns no chunks for whitespace-only input', () => {
  assert.deepEqual(chunkText(' \n\t ', { chunkSize: 100, overlap: 10 }), []);
});

test('rejects overlap equal to the chunk size', () => {
  assert.throws(
    () => chunkText('text', { chunkSize: 100, overlap: 100 }),
    /smaller than chunk size/,
  );
});
