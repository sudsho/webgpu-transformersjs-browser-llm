// Offline smoke: exercises the whole non-model pipeline under plain Node,
// with no WebGPU device, no browser, and no model weights. It proves the
// pieces that do NOT need a GPU actually run and fit together:
//
//   synthetic PDF text -> chunker -> tiny vector index (fake embeddings)
//   -> retrieval -> RAG prompt build -> answer tidy, plus the WebGPU
//   capability probe taking its Node fallback path.
//
// The real in-browser LLM (Phi-3-mini via transformers.js on WebGPU) is
// deliberately NOT loaded here. That path needs a WebGPU browser + GPU and
// is documented in the README. Run with:  npx vite-node scripts/smoke.ts
//
// Everything below is deterministic: the "embeddings" are a small hashed
// bag-of-words projection, not a model, so the output is stable and needs
// no network.

import { chunkPdf } from '../src/pdf/chunker';
import type { IngestedPdf } from '../src/pdf/ingest';
import { VectorIndex, l2Normalize } from '../src/vector/tfjs_index';
import type { Chunk } from '../src/pdf/chunker';
import { buildPrompt, dedupeHits, tidyAnswer } from '../src/chat/rag';
import { detectWebGpu } from '../src/model/webgpu_detect';

const DIM = 256;

// A tiny stopword list so the toy embedder keys on content words instead of
// function words that every document shares. A real embedder learns this;
// here we hard-code it to keep the demo readable.
const STOP = new Set(
  'the a an of to in on at for and or is are does do from about use after with by initial'.split(
    ' ',
  ),
);

// A stand-in for a real embedding model: hash each content word into a
// fixed-width vector and L2-normalize. Not semantically smart, but enough to
// make cosine retrieval prefer chunks that share vocabulary with the query,
// which is all this smoke needs to demonstrate the wiring.
function fakeEmbed(text: string): Float32Array {
  const v = new Float32Array(DIM);
  for (const word of text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)) {
    if (STOP.has(word)) continue;
    let h = 2166136261;
    for (let i = 0; i < word.length; i++) {
      h ^= word.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    v[Math.abs(h) % DIM] += 1;
  }
  return l2Normalize(v);
}

// Two tiny synthetic "PDFs". No files on disk, no pdf.js, no network.
const docs: IngestedPdf[] = [
  {
    fileName: 'solar.pdf',
    numPages: 1,
    pages: [
      {
        page: 1,
        text:
          'The solar array on the roof generates about twelve kilowatts at peak. ' +
          'Battery storage holds thirty kilowatt hours for use after sunset. ' +
          'The inverter converts direct current from the panels to alternating current.',
      },
    ],
  },
  {
    fileName: 'water.pdf',
    numPages: 1,
    pages: [
      {
        page: 1,
        text:
          'The rainwater tank collects runoff from the roof gutters. ' +
          'A first flush diverter discards the initial dirty water. ' +
          'The pump pressurizes the line to the garden irrigation drippers.',
      },
    ],
  },
];

function log(label: string, value: unknown): void {
  console.log(`${label}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
}

async function main(): Promise<void> {
  console.log('=== offline smoke: browser-llm non-model pipeline ===\n');

  // 1) WebGPU capability probe. In Node there is no navigator.gpu, so this
  //    must take the documented fallback path rather than throwing.
  const report = await detectWebGpu();
  log('webgpu.hasWebGpu', report.hasWebGpu);
  log('webgpu.backend', report.backend);
  log('webgpu.reason', report.reason ?? '(none)');
  if (report.hasWebGpu) {
    throw new Error('smoke expected the Node fallback path, but WebGPU was reported present');
  }
  console.log('  -> model/GPU/browser path correctly SKIPPED under Node\n');

  // 2) Chunk the synthetic docs.
  const index = new VectorIndex<Chunk>();
  let totalChunks = 0;
  for (const doc of docs) {
    const chunks = chunkPdf(doc, { targetTokens: 40, overlapTokens: 8 });
    for (const c of chunks) index.add(c.id, fakeEmbed(c.text), c);
    totalChunks += chunks.length;
  }
  log('chunks.total', totalChunks);
  log('index.size', index.size());
  log('index.dim', index.dimension());
  console.log('');

  // 3) Retrieve + build a RAG prompt for a question about the solar doc.
  const question = 'How much power does the solar array produce and where is the energy stored?';
  const qv = fakeEmbed(question);
  const raw = index.search(qv, 8);
  const hits = dedupeHits(raw, 3);
  log('query', question);
  log(
    'retrieved',
    hits.map((h) => `${h.meta.fileName} p.${h.meta.page} (score ${h.score.toFixed(3)})`),
  );
  // The toy hashed embedder is not a real model, so we assert only that the
  // relevant doc is retrieved at all, not that it wins an exact ranking race.
  if (!hits.some((h) => h.meta.fileName === 'solar.pdf')) {
    throw new Error('smoke expected solar.pdf among the retrieved hits');
  }

  const built = buildPrompt({ question, hits });
  console.log('\n--- built prompt (fed to the LLM in the real app) ---');
  console.log(built.text);
  console.log('--- end prompt ---\n');
  log('prompt.citationCount', built.citations.length);

  // 4) Answer post-processing. We do NOT have a model, so simulate a raw
  //    model string and show tidyAnswer cleaning stop-tokens + clamping
  //    out-of-range citation markers.
  const simulatedRaw =
    'The array produces about twelve kilowatts [1]. Energy is stored in a battery [1]. ' +
    'Unrelated ref [9] should be dropped.<|end|>';
  const tidy = tidyAnswer(simulatedRaw, built.citations.length);
  log('tidyAnswer.in', simulatedRaw);
  log('tidyAnswer.out', tidy);
  if (tidy.includes('[9]') || tidy.includes('<|end|>')) {
    throw new Error('smoke expected tidyAnswer to strip stop tokens and out-of-range citations');
  }

  console.log('\nOK: offline pipeline ran end to end (no GPU, no browser, no model weights).');
}

main().catch((e) => {
  console.error('SMOKE FAILED:', e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
