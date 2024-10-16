import { describe, it, expect } from 'vitest';
import { buildPrompt, dedupeHits, tidyAnswer } from '../src/chat/rag';
import type { Chunk } from '../src/pdf/chunker';
import type { SearchHit } from '../src/vector/tfjs_index';

function hit(fileName: string, page: number, text: string, score = 0.9): SearchHit<Chunk> {
  return {
    id: `${fileName}::${page}::0`,
    score,
    meta: { id: `${fileName}::${page}::0`, fileName, page, offset: 0, text },
  };
}

describe('buildPrompt', () => {
  it('emits system + user + assistant sections in phi chat format', () => {
    const p = buildPrompt({ question: 'What is X?', hits: [hit('a.pdf', 1, 'X is a thing.')] });
    expect(p.text).toContain('<|system|>');
    expect(p.text).toContain('<|user|>');
    expect(p.text).toContain('<|assistant|>');
    expect(p.text).toContain('Question: What is X?');
    expect(p.text).toContain('[1] a.pdf p.1');
    expect(p.text).toContain('X is a thing.');
    expect(p.citations).toHaveLength(1);
  });

  it('respects maxContextChars and always keeps at least one source', () => {
    const hits = [hit('a.pdf', 1, 'x'.repeat(500)), hit('b.pdf', 2, 'y'.repeat(500))];
    const p = buildPrompt({ question: 'q', hits }, { maxContextChars: 400 });
    // first hit alone exceeds 400 but we still include it
    expect(p.citations).toHaveLength(1);
    expect(p.citations[0].meta.fileName).toBe('a.pdf');
  });

  it('renumbers citations 1..N in prompt order', () => {
    const hits = [hit('a.pdf', 1, 'aa'), hit('b.pdf', 5, 'bb'), hit('c.pdf', 9, 'cc')];
    const p = buildPrompt({ question: 'q', hits });
    expect(p.text).toContain('[1] a.pdf p.1');
    expect(p.text).toContain('[2] b.pdf p.5');
    expect(p.text).toContain('[3] c.pdf p.9');
  });
});

describe('dedupeHits', () => {
  it('collapses hits from the same file+page and honors k', () => {
    const hits = [
      hit('a.pdf', 1, 'x1', 0.99),
      hit('a.pdf', 1, 'x2', 0.95),
      hit('b.pdf', 2, 'y', 0.9),
      hit('c.pdf', 4, 'z', 0.8),
    ];
    const out = dedupeHits(hits, 2);
    expect(out.map((h) => h.meta.fileName)).toEqual(['a.pdf', 'b.pdf']);
  });
});

describe('tidyAnswer', () => {
  it('strips phi end tokens', () => {
    expect(tidyAnswer('  hello <|end|> ', 0)).toBe('hello');
  });

  it('keeps valid citation refs, drops out-of-range ones', () => {
    const s = tidyAnswer('See [1] and [7] for details.', 3);
    expect(s).toContain('[1]');
    expect(s).not.toContain('[7]');
  });
});
