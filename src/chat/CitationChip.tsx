import type { Chunk } from '../pdf/chunker';

export interface CitationChipProps {
  index: number;
  chunk: Chunk;
  score: number;
  onClick?: (c: Chunk) => void;
}

export function CitationChip({ index, chunk, score, onClick }: CitationChipProps) {
  return (
    <button
      type="button"
      onClick={() => onClick?.(chunk)}
      title={chunk.text.slice(0, 200) + (chunk.text.length > 200 ? '...' : '')}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '2px 8px',
        marginRight: 6,
        marginTop: 4,
        borderRadius: 12,
        border: '1px solid #d0d7de',
        background: '#f6f8fa',
        fontSize: 12,
        cursor: 'pointer',
      }}
    >
      <span style={{ fontWeight: 600 }}>[{index}]</span>
      <span>{chunk.fileName}</span>
      <span style={{ opacity: 0.7 }}>p.{chunk.page}</span>
      <span style={{ opacity: 0.5 }}>{score.toFixed(2)}</span>
    </button>
  );
}
