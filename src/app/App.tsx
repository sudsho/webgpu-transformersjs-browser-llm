import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { extractPdf, configurePdfWorker } from '../pdf/ingest';
import { chunkPdf, type Chunk } from '../pdf/chunker';
import { VectorIndex, type SearchHit } from '../vector/tfjs_index';
import { buildPrompt, dedupeHits, tidyAnswer } from '../chat/rag';
import { ChatWindow, type Turn } from '../chat/ChatWindow';
import type { WebGpuReport } from '../model/webgpu_detect';
// Vite resolves this to the pdf.js worker asset served from same-origin.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

configurePdfWorker(pdfWorkerUrl);

interface WorkerHandle {
  post: (m: unknown) => void;
  onMessage: (cb: (m: unknown) => void) => () => void;
}

function makeWorker(): WorkerHandle {
  const w = new Worker(new URL('../workers/model.worker.ts', import.meta.url), { type: 'module' });
  const post = (m: unknown) => w.postMessage(m);
  const onMessage = (cb: (m: unknown) => void) => {
    const h = (e: MessageEvent) => cb(e.data);
    w.addEventListener('message', h);
    return () => w.removeEventListener('message', h);
  };
  return { post, onMessage };
}

export function App() {
  const [report, setReport] = useState<WebGpuReport | null>(null);
  const [modelReady, setModelReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>('idle');
  const [chunkCount, setChunkCount] = useState(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const indexRef = useRef(new VectorIndex<Chunk>());
  const workerRef = useRef<WorkerHandle | null>(null);
  const pendingRef = useRef(new Map<string, (m: unknown) => void>());

  useEffect(() => {
    const w = makeWorker();
    workerRef.current = w;
    const off = w.onMessage((raw) => {
      const m = raw as { type: string; id?: string; report?: WebGpuReport };
      if (m.type === 'ready' && m.report) {
        setReport(m.report);
        setModelReady(true);
        setStatus('model loaded');
        return;
      }
      const id = m.id;
      if (id && pendingRef.current.has(id)) {
        pendingRef.current.get(id)!(raw);
      }
    });
    setStatus('loading model (first visit downloads weights)...');
    w.post({ type: 'init' });
    return off;
  }, []);

  const call = useCallback(async <T,>(msg: { type: string } & Record<string, unknown>): Promise<T> => {
    const id = crypto.randomUUID();
    return new Promise<T>((resolve, reject) => {
      pendingRef.current.set(id, (raw) => {
        pendingRef.current.delete(id);
        const m = raw as { type: string; message?: string };
        if (m.type === 'error') reject(new Error(m.message));
        else resolve(raw as T);
      });
      workerRef.current!.post({ ...msg, id });
    });
  }, []);

  const onFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0 || !modelReady) return;
      setBusy(true);
      try {
        for (const f of Array.from(files)) {
          setStatus(`extracting ${f.name}`);
          const pdf = await extractPdf(f);
          const chunks = chunkPdf(pdf);
          setStatus(`embedding ${chunks.length} chunks`);
          const batch = 16;
          for (let i = 0; i < chunks.length; i += batch) {
            const slice = chunks.slice(i, i + batch);
            const res = await call<{ vectors: Float32Array[] }>({
              type: 'embed',
              texts: slice.map((c) => c.text),
            });
            for (let j = 0; j < slice.length; j++) {
              indexRef.current.add(slice[j].id, res.vectors[j], slice[j]);
            }
          }
          setChunkCount(indexRef.current.size());
        }
        setStatus('ready');
      } catch (e) {
        setStatus(`error: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setBusy(false);
      }
    },
    [modelReady, call],
  );

  const onAsk = useCallback(
    async (q: string) => {
      setBusy(true);
      setTurns((t) => [...t, { role: 'user', text: q }]);
      try {
        setStatus('embedding query');
        const qres = await call<{ vectors: Float32Array[] }>({ type: 'embed', texts: [q] });
        setStatus('retrieving');
        const raw = indexRef.current.search(qres.vectors[0], 8) as SearchHit<Chunk>[];
        const hits = dedupeHits(raw, 4);
        const built = buildPrompt({ question: q, hits });
        setStatus('generating');
        const gen = await call<{ text: string }>({
          type: 'generate',
          prompt: built.text,
          maxNewTokens: 384,
        });
        const answer = tidyAnswer(gen.text, built.citations.length);
        setTurns((t) => [...t, { role: 'assistant', text: answer, citations: built.citations }]);
        setStatus('ready');
      } catch (e) {
        setTurns((t) => [
          ...t,
          { role: 'assistant', text: `error: ${e instanceof Error ? e.message : String(e)}` },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [call],
  );

  const backendLabel = useMemo(() => {
    if (!report) return 'detecting';
    return report.hasWebGpu ? `WebGPU (${report.adapterInfo?.vendor ?? 'gpu'})` : report.backend;
  }, [report]);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 16, maxWidth: 960, margin: 'auto' }}>
      <header style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Browser LLM Q&amp;A</h1>
        <p style={{ margin: '4px 0', opacity: 0.75 }}>
          Local only. Runs Phi-3-mini in your tab. Nothing leaves your machine.
        </p>
        <p style={{ margin: '4px 0', fontSize: 12 }}>
          backend: <b>{backendLabel}</b> | chunks: {chunkCount} | status: {status}
        </p>
      </header>
      <section style={{ marginBottom: 12 }}>
        <input
          type="file"
          multiple
          accept="application/pdf"
          onChange={(e) => onFiles(e.target.files)}
          disabled={!modelReady || busy}
        />
      </section>
      <ChatWindow
        turns={turns}
        busy={busy}
        disabled={!modelReady || chunkCount === 0}
        onAsk={onAsk}
      />
    </main>
  );
}
