// Web Worker that owns the heavy model pipelines. The main thread posts
// messages to say "load", "embed", or "generate", and this worker replies
// with the result. Keeping this off the main thread means WebGPU compile
// work and any wasm heap allocations do not freeze the UI, and it also
// isolates the transformers.js import from React fast-refresh.

import { detectWebGpu } from '../model/webgpu_detect';
import { loadEmbedder, loadLlm, type Embedder, type LlmGenerator } from '../model/loader';
import type { WebGpuReport } from '../model/webgpu_detect';

type InMsg =
  | { type: 'init' }
  | { type: 'embed'; id: string; texts: string[] }
  | { type: 'generate'; id: string; prompt: string; maxNewTokens?: number };

type OutMsg =
  | { type: 'ready'; report: WebGpuReport; embedderDim: number }
  | { type: 'embed:result'; id: string; vectors: Float32Array[] }
  | { type: 'generate:result'; id: string; text: string }
  | { type: 'generate:token'; id: string; piece: string }
  | { type: 'error'; id?: string; message: string };

let embedder: Embedder | null = null;
let llm: LlmGenerator | null = null;
let report: WebGpuReport | null = null;

function post(m: OutMsg): void {
  (self as unknown as { postMessage: (m: OutMsg) => void }).postMessage(m);
}

async function ensureReady(): Promise<void> {
  if (!report) report = await detectWebGpu({ requestDevice: true });
  if (!embedder) embedder = await loadEmbedder(report);
  if (!llm) llm = await loadLlm(report);
}

self.addEventListener('message', async (ev: MessageEvent<InMsg>) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') {
      await ensureReady();
      post({ type: 'ready', report: report!, embedderDim: embedder!.dim });
      return;
    }
    if (msg.type === 'embed') {
      await ensureReady();
      const vectors = await embedder!.embed(msg.texts);
      post({ type: 'embed:result', id: msg.id, vectors });
      return;
    }
    if (msg.type === 'generate') {
      await ensureReady();
      const text = await llm!.generate(msg.prompt, {
        maxNewTokens: msg.maxNewTokens,
        onToken: (piece) => post({ type: 'generate:token', id: msg.id, piece }),
      });
      post({ type: 'generate:result', id: msg.id, text });
      return;
    }
    post({ type: 'error', message: `unknown message: ${(msg as { type: string }).type}` });
  } catch (e) {
    post({
      type: 'error',
      id: (msg as { id?: string }).id,
      message: e instanceof Error ? e.message : String(e),
    });
  }
});
