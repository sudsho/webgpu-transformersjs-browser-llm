// Retrieval-augmented generation glue. Pure functions where possible so
// the important logic (prompt shape, retrieval selection) is unit-testable
// without touching WebGPU or model weights.

import type { Chunk } from '../pdf/chunker';
import type { SearchHit } from '../vector/tfjs_index';

export interface RagContext {
  question: string;
  hits: SearchHit<Chunk>[];
}

export interface BuiltPrompt {
  text: string;
  citations: SearchHit<Chunk>[];
}

// Phi-3 mini uses a specific chat template. We inline it here so we do not
// depend on the tokenizer's apply_chat_template at prompt-build time, which
// keeps this file testable outside the browser.
const SYSTEM = [
  'You answer questions strictly from the provided sources.',
  'If the sources do not contain the answer, say you do not know.',
  'Cite sources inline using [n] where n is the source number.',
].join(' ');

export function buildPrompt(ctx: RagContext, opts: { maxContextChars?: number } = {}): BuiltPrompt {
  const cap = opts.maxContextChars ?? 4000;
  const usedHits: SearchHit<Chunk>[] = [];
  let sourcesBlock = '';
  for (let i = 0; i < ctx.hits.length; i++) {
    const h = ctx.hits[i];
    const chunk = h.meta;
    const header = `[${i + 1}] ${chunk.fileName} p.${chunk.page}\n`;
    const piece = header + chunk.text + '\n\n';
    if (sourcesBlock.length + piece.length > cap && usedHits.length > 0) break;
    sourcesBlock += piece;
    usedHits.push(h);
  }

  const user = `Question: ${ctx.question.trim()}\n\nSources:\n${sourcesBlock.trim()}`;
  const text =
    `<|system|>\n${SYSTEM}<|end|>\n` + `<|user|>\n${user}<|end|>\n` + `<|assistant|>\n`;
  return { text, citations: usedHits };
}

// De-duplicate hits by (fileName, page) so the top-k does not saturate on
// contiguous overlapping chunks of one page.
export function dedupeHits(hits: SearchHit<Chunk>[], k: number): SearchHit<Chunk>[] {
  const seen = new Set<string>();
  const out: SearchHit<Chunk>[] = [];
  for (const h of hits) {
    const key = `${h.meta.fileName}::${h.meta.page}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(h);
    if (out.length >= k) break;
  }
  return out;
}

// Minimal answer post-process: trim, remove stop-tokens some phi runtimes
// leak, and clip citation numbers that reference a source we did not
// actually include.
export function tidyAnswer(raw: string, citationCount: number): string {
  let s = raw.replace(/<\|end\|>|<\|endoftext\|>/g, '').trim();
  s = s.replace(/\[(\d+)\]/g, (_, n) => {
    const i = Number(n);
    return i >= 1 && i <= citationCount ? `[${i}]` : '';
  });
  return s.trim();
}
