// Thin wrapper around @huggingface/transformers pipelines. Two loaders:
// an embedder for retrieval and a text-generation LLM for answers. Both
// prefer WebGPU. Both are lazy: the pipeline is created on first call and
// cached in-module. The heavy work is expected to run in a Web Worker,
// see workers/model.worker.ts; this file is safe to import from either
// window or worker context.

import { pipeline, env } from '@huggingface/transformers';
import type { WebGpuReport } from './webgpu_detect';

// transformers.js will otherwise try to hit huggingface.co on every load
// with etag revalidation. For a browser-only app we prefer to route the
// blob through our OPFS cache instead.
env.allowRemoteModels = true;
env.allowLocalModels = false;

export interface ModelIds {
  embedderId: string;
  llmId: string;
}

export const DEFAULT_MODELS: ModelIds = {
  embedderId: 'Xenova/all-MiniLM-L6-v2',
  llmId: 'Xenova/Phi-3-mini-4k-instruct-onnx-web',
};

// A minimal type surface. Keeps consumer code free of transformers.js
// specific types leaking upward.
export interface Embedder {
  embed: (texts: string[]) => Promise<Float32Array[]>;
  dim: number;
}

export interface LlmGenerator {
  generate: (prompt: string, opts?: GenerateOptions) => Promise<string>;
}

export interface GenerateOptions {
  maxNewTokens?: number;
  temperature?: number;
  topP?: number;
  onToken?: (piece: string) => void;
}

let cachedEmbedder: Embedder | null = null;
let cachedLlm: LlmGenerator | null = null;

function pickDevice(report: WebGpuReport): 'webgpu' | 'wasm' {
  return report.hasWebGpu ? 'webgpu' : 'wasm';
}

export async function loadEmbedder(
  report: WebGpuReport,
  id: string = DEFAULT_MODELS.embedderId,
): Promise<Embedder> {
  if (cachedEmbedder) return cachedEmbedder;
  const device = pickDevice(report);
  const pipe = await pipeline('feature-extraction', id, {
    device,
    dtype: device === 'webgpu' ? 'fp16' : 'q8',
  } as never);

  const embed = async (texts: string[]): Promise<Float32Array[]> => {
    const out = (await (pipe as unknown as (
      t: string[],
      o: unknown,
    ) => Promise<{ data: Float32Array; dims: number[] }>)(texts, {
      pooling: 'mean',
      normalize: true,
    })) as { data: Float32Array; dims: number[] };
    const dim = out.dims[out.dims.length - 1];
    const results: Float32Array[] = [];
    for (let i = 0; i < texts.length; i++) {
      results.push(out.data.slice(i * dim, (i + 1) * dim));
    }
    return results;
  };
  // probe dimension with a throwaway call
  const probe = await embed(['probe']);
  cachedEmbedder = { embed, dim: probe[0].length };
  return cachedEmbedder;
}

export async function loadLlm(
  report: WebGpuReport,
  id: string = DEFAULT_MODELS.llmId,
): Promise<LlmGenerator> {
  if (cachedLlm) return cachedLlm;
  const device = pickDevice(report);
  const pipe = await pipeline('text-generation', id, {
    device,
    dtype: 'q4',
  } as never);

  const generate = async (prompt: string, opts: GenerateOptions = {}): Promise<string> => {
    const out = (await (pipe as unknown as (t: string, o: unknown) => Promise<unknown>)(prompt, {
      max_new_tokens: opts.maxNewTokens ?? 256,
      temperature: opts.temperature ?? 0.2,
      top_p: opts.topP ?? 0.9,
      do_sample: (opts.temperature ?? 0.2) > 0,
      return_full_text: false,
      callback_function: opts.onToken
        ? (tokens: unknown) => {
            const t = tokens as { output_text?: string }[];
            if (Array.isArray(t) && t[0]?.output_text) opts.onToken!(t[0].output_text);
          }
        : undefined,
    })) as { generated_text?: string }[] | { generated_text: string };
    if (Array.isArray(out)) return out[0]?.generated_text ?? '';
    return out.generated_text ?? '';
  };

  cachedLlm = { generate };
  return cachedLlm;
}

export function _resetCachesForTest(): void {
  cachedEmbedder = null;
  cachedLlm = null;
}

// Convenience for the UI: hint at what the first-load download will be.
// Numbers are the packed sizes we have measured for the default model ids.
export function estimatedDownloadBytes(ids: ModelIds = DEFAULT_MODELS): number {
  const base: Record<string, number> = {
    'Xenova/all-MiniLM-L6-v2': 25 * 1024 * 1024,
    'Xenova/Phi-3-mini-4k-instruct-onnx-web': 1400 * 1024 * 1024,
  };
  return (base[ids.embedderId] ?? 0) + (base[ids.llmId] ?? 0);
}
