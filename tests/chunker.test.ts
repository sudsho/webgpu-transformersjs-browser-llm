import { describe, it, expect } from 'vitest';
import { chunkPdf, tokenize } from '../src/pdf/chunker';
import type { IngestedPdf } from '../src/pdf/ingest';

function pdfFor(text: string): IngestedPdf {
  return { fileName: 'test.pdf', numPages: 1, pages: [{ page: 1, text }] };
}

describe('tokenize', () => {
  it('splits on whitespace', () => {
    expect(tokenize('hello   world\n foo')).toEqual(['hello', 'world', 'foo']);
  });

  it('returns [] for empty', () => {
    expect(tokenize('')).toEqual([]);
  });
});

describe('chunkPdf', () => {
  it('returns [] when a page is empty', () => {
    const chunks = chunkPdf(pdfFor(''), { targetTokens: 50, overlapTokens: 10 });
    expect(chunks).toEqual([]);
  });

  it('emits a single chunk for short input', () => {
    const chunks = chunkPdf(pdfFor('one two three'), { targetTokens: 50, overlapTokens: 10 });
    expect(chunks).toHaveLength(1);
    expect(chunks[0].text).toBe('one two three');
    expect(chunks[0].page).toBe(1);
    expect(chunks[0].offset).toBe(0);
  });

  it('respects target size + overlap and stays chronological in offsets', () => {
    const words = Array.from({ length: 500 }, (_, i) => `w${i}`).join(' ');
    // targetTokens 200 -> ~150 words. overlap 40 -> ~30 words.
    const chunks = chunkPdf(pdfFor(words), { targetTokens: 200, overlapTokens: 40 });
    expect(chunks.length).toBeGreaterThan(1);
    // offsets strictly increase
    for (let i = 1; i < chunks.length; i++) {
      expect(chunks[i].offset).toBeGreaterThan(chunks[i - 1].offset);
    }
    // no chunk exceeds target
    for (const c of chunks) {
      expect(c.text.split(' ').length).toBeLessThanOrEqual(150);
    }
  });

  it('ids include file + page + offset for citation', () => {
    const chunks = chunkPdf(pdfFor('a b c d e'), { targetTokens: 10, overlapTokens: 0 });
    expect(chunks[0].id).toBe('test.pdf::1::0');
  });
});
