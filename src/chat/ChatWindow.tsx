import { useState } from 'react';
import type { Chunk } from '../pdf/chunker';
import type { SearchHit } from '../vector/tfjs_index';
import { CitationChip } from './CitationChip';

export interface Turn {
  role: 'user' | 'assistant';
  text: string;
  citations?: SearchHit<Chunk>[];
}

export interface ChatWindowProps {
  turns: Turn[];
  busy: boolean;
  disabled: boolean;
  onAsk: (q: string) => void;
  onOpenChunk?: (c: Chunk) => void;
}

export function ChatWindow({ turns, busy, disabled, onAsk, onOpenChunk }: ChatWindowProps) {
  const [q, setQ] = useState('');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = q.trim();
    if (!v || busy || disabled) return;
    onAsk(v);
    setQ('');
  }

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        style={{
          border: '1px solid #d0d7de',
          borderRadius: 6,
          padding: 12,
          minHeight: 240,
          maxHeight: '55vh',
          overflowY: 'auto',
          background: 'white',
        }}
      >
        {turns.length === 0 && (
          <p style={{ opacity: 0.6 }}>Load one or more PDFs, then ask a question.</p>
        )}
        {turns.map((t, i) => (
          <div key={i} style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 600, marginBottom: 2 }}>
              {t.role === 'user' ? 'You' : 'Assistant'}
            </div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{t.text}</div>
            {t.citations && t.citations.length > 0 && (
              <div>
                {t.citations.map((h, j) => (
                  <CitationChip
                    key={h.id}
                    index={j + 1}
                    chunk={h.meta}
                    score={h.score}
                    onClick={onOpenChunk}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
        {busy && <div style={{ opacity: 0.7 }}>Thinking...</div>}
      </div>
      <form onSubmit={submit} style={{ display: 'flex', gap: 8 }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={disabled ? 'Load a PDF first' : 'Ask a question about your PDFs'}
          disabled={disabled || busy}
          style={{ flex: 1, padding: 8, fontSize: 14 }}
        />
        <button type="submit" disabled={disabled || busy || q.trim().length === 0}>
          Ask
        </button>
      </form>
    </section>
  );
}
