import assert from 'node:assert/strict';
import test from 'node:test';
import { chunkText } from './chunking.js';
import { documentSettings, extractPdf } from './documents.js';

function makeSinglePagePdf(text: string): Buffer {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf);
}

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

test('accepts multipart chunk settings supplied as strings', () => {
  assert.deepEqual(
    documentSettings({ chunkSize: '800', overlap: '120' }),
    { chunkSize: 800, overlap: 120 },
  );
});

test('rejects upload data without a PDF signature', async () => {
  await assert.rejects(
    extractPdf(Buffer.from('not a PDF')),
    /not a valid PDF/,
  );
});

test('extracts text from a valid PDF upload', async () => {
  const text = await extractPdf(makeSinglePagePdf('KnowledgeBase PDF test'));
  assert.match(text, /KnowledgeBase PDF test/);
});
