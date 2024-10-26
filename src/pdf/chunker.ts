// Simple word-based chunker with configurable overlap. Deliberately keeps
// chunks addressable back to (fileName, page, offset) so the retrieval layer
// can surface citations.

import type { IngestedPdf } from './ingest';

export interface Chunk {
  id: string;
  fileName: string;
  page: number;
  offset: number;
  text: string;
}

export interface ChunkOptions {
  // approximate token budget per chunk. We treat 1 token ~= 0.75 words which
  // is a common English heuristic and good enough for retrieval sizing.
  targetTokens: number;
  overlapTokens: number;
}

const DEFAULTS: ChunkOptions = { targetTokens: 220, overlapTokens: 40 };

export function chunkPdf(pdf: IngestedPdf, opts: Partial<ChunkOptions> = {}): Chunk[] {
  const cfg: ChunkOptions = { ...DEFAULTS, ...opts };
  const targetWords = Math.max(20, Math.round(cfg.targetTokens * 0.75));
  const overlapWords = Math.max(0, Math.min(targetWords - 1, Math.round(cfg.overlapTokens * 0.75)));

  const chunks: Chunk[] = [];
  for (const p of pdf.pages) {
    const words = tokenize(p.text);
    if (words.length === 0) continue;
    let start = 0;
    while (start < words.length) {
      const end = Math.min(words.length, start + targetWords);
      const slice = words.slice(start, end);
      chunks.push({
        id: `${pdf.fileName}::${p.page}::${start}`,
        fileName: pdf.fileName,
        page: p.page,
        offset: start,
        text: slice.join(' '),
      });
      if (end === words.length) break;
      const next = end - overlapWords;
      // guard against pathological overlap that would loop forever on tiny
      // targetTokens configurations.
      start = next > start ? next : start + 1;
    }
  }
  return chunks;
}

// naive whitespace tokenizer, preserves punctuation attached to words.
export function tokenize(text: string): string[] {
  return text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
}
