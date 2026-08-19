# webgpu-transformersjs-browser-llm

Local-only in-browser LLM Q&A over your own PDFs: transformers.js on WebGPU for embeddings and generation, pdf.js for ingest, a small in-memory cosine index for retrieval. No server, no egress. The browser tab is the whole stack.

## Status

The build and the non-model logic are verified to run offline under Node. Specifically:

- `npm install` succeeds.
- `npm run build` (`tsc -b && vite build`) type-checks and produces a `dist/` bundle.
- `npm test` (vitest) passes: 23 tests across the chunker, the vector index, the RAG prompt builder, and the WebGPU capability probe.
- `npm run smoke` runs the entire non-model pipeline end to end in plain Node, no GPU and no model weights, and prints a real transcript.

The one part that is NOT verified here is the actual in-browser LLM inference. Loading Phi-3-mini and generating tokens needs a real WebGPU browser plus a GPU with enough VRAM, so it cannot run inside a Node smoke. That path is wired (`src/model/loader.ts`, `src/workers/model.worker.ts`) but should be treated as untested until you run it in a browser. See "What needs a GPU or a browser" below.

## Quick start (runs offline)

Node 22 and npm 11. No network is needed after `npm install`, and no GPU or browser is needed for any of the commands below.

```
npm install
npm run build     # tsc -b && vite build -> dist/
npm test          # vitest, 23 tests
npm run smoke     # end-to-end non-model pipeline in Node
```

### Real output: `npm test`

```
 RUN  v2.1.9 C:/.../webgpu-transformersjs-browser-llm

 ✓ tests/webgpu_detect.test.ts (3 tests) 6ms
 ✓ tests/chunker.test.ts (6 tests) 7ms
 ✓ tests/rag.test.ts (6 tests) 7ms
 ✓ tests/tfjs_index.test.ts (8 tests) 8ms

 Test Files  4 passed (4)
      Tests  23 passed (23)
```

### Real output: `npm run build`

```
vite v5.4.21 building for production...
transforming...
✓ 38 modules transformed.
dist/index.html                                        0.41 kB
dist/assets/model.worker-BUQxqPt0.js                 871.64 kB
dist/assets/pdf.worker.min-yatZIOMy.mjs            1,375.84 kB
dist/assets/ort-wasm-simd-threaded.jsep-*.wasm    21,596.02 kB
dist/assets/index-*.js                               484.41 kB │ gzip: 147.13 kB
✓ built in 5.82s
```

### Real output: `npm run smoke`

The smoke feeds two synthetic in-memory "PDFs" through chunking, a tiny vector index (using a deterministic toy hashed embedder, not a model), retrieval, RAG prompt construction, and answer tidy. It also runs the WebGPU probe, which correctly takes its Node fallback path.

```
=== offline smoke: browser-llm non-model pipeline ===

webgpu.hasWebGpu: false
webgpu.backend: wasm-simd
webgpu.reason: navigator.gpu missing
  -> model/GPU/browser path correctly SKIPPED under Node

chunks.total: 3
index.size: 3
index.dim: 256

query: How much power does the solar array produce and where is the energy stored?
retrieved: ["solar.pdf p.1 (score 0.145)","water.pdf p.1 (score 0.079)"]

--- built prompt (fed to the LLM in the real app) ---
<|system|>
You answer questions strictly from the provided sources. If the sources do not contain the answer, say you do not know. Cite sources inline using [n] where n is the source number.<|end|>
<|user|>
Question: How much power does the solar array produce and where is the energy stored?

Sources:
[1] solar.pdf p.1
The solar array on the roof generates about twelve kilowatts at peak. Battery storage holds thirty kilowatt hours for use after sunset. The inverter converts direct current from the panels

[2] water.pdf p.1
The rainwater tank collects runoff from the roof gutters. A first flush diverter discards the initial dirty water. The pump pressurizes the line to the garden irrigation drippers.<|end|>
<|assistant|>

--- end prompt ---

prompt.citationCount: 2
tidyAnswer.in: The array produces about twelve kilowatts [1]. Energy is stored in a battery [1]. Unrelated ref [9] should be dropped.<|end|>
tidyAnswer.out: The array produces about twelve kilowatts [1]. Energy is stored in a battery [1]. Unrelated ref  should be dropped.

OK: offline pipeline ran end to end (no GPU, no browser, no model weights).
```

The toy embedder in the smoke is a hashed bag-of-words with a small stopword filter, not a real embedding model. It exists only to drive cosine retrieval so the wiring can be exercised. In the real app the embeddings come from `Xenova/all-MiniLM-L6-v2` via transformers.js.

## Motivation

Some content categories cannot legally or contractually be shipped to a hosted LLM API. Medical records, sealed court filings, unredacted financial statements, and internal HR complaints all share that constraint. A hosted RAG stack is easy to build; a hosted RAG stack that satisfies HIPAA, HITRUST, or a bank's model-risk policy is not.

The alternative here is to run the whole pipeline inside one browser tab. The user drops in PDFs, the browser extracts text, embeds chunks, retrieves top-k, and generates answers with an int4 quantized small model on WebGPU. No server. No egress.

## Architecture

```
   +--------------+     +--------------+     +---------------+
   |  file input  | --> |  pdf.js      | --> |  chunker      |
   +--------------+     +--------------+     +-------+-------+
                                                     |
                                                     v
   +-----------------------+     +-----------+   +---+-----+
   | transformers.js       | <-- | worker    |<--| embedder|
   | (embedder + LLM)      |     | (module)  |   +---------+
   +-----------+-----------+     +-----------+
               |                     ^
               v                     |
       +-------+--------+    +-------+---------+
       | in-memory      |<---| retrieve top-k  |
       | vector index   |    +-----------------+
       +----------------+
```

- **Ingest**: `pdfjs-dist` 4.7 extracts text page by page from a `File` object.
- **Chunk**: word-based chunker with a target of ~220 tokens and 40-token overlap. Chunk ids encode `(fileName, page, offset)` so retrieval hits render as clickable citations.
- **Embed**: `Xenova/all-MiniLM-L6-v2` via the transformers.js `feature-extraction` pipeline, WebGPU preferred, wasm SIMD fallback. Vectors L2-normalized.
- **Retrieve**: in-memory cosine index, no external DB, no IndexedDB. Deduplicated to at most one hit per `(file, page)` pair.
- **Generate**: int4 Phi-3-mini via the transformers.js `text-generation` pipeline. The default id in `loader.ts` is `Xenova/Phi-3-mini-4k-instruct-onnx-web`. If that id does not resolve in your transformers.js version, pin a known-good one such as `microsoft/Phi-3-mini-4k-instruct-onnx-web`.
- **Isolation**: a dedicated Web Worker owns the pipelines so shader compilation and wasm allocation do not stall the UI.

## Layout

```
src/
  app/App.tsx             main UI + wiring
  chat/ChatWindow.tsx     turn list + input
  chat/CitationChip.tsx   clickable [n] chip
  chat/rag.ts             prompt build + dedupe + tidy (pure)
  model/loader.ts         transformers.js pipeline wrappers
  model/webgpu_detect.ts  capability probe + fallback (pure)
  pdf/ingest.ts           pdf.js text extraction
  pdf/chunker.ts          chunking (pure)
  vector/tfjs_index.ts    in-memory cosine index (pure)
  workers/model.worker.ts owns transformers.js pipelines
scripts/
  smoke.ts                offline end-to-end non-model smoke
tests/
  chunker.test.ts
  rag.test.ts
  tfjs_index.test.ts
  webgpu_detect.test.ts
docs/
  architecture.md  webgpu_notes.md  privacy.md  ...
index.html                Vite entry (root)
```

## What is verified offline vs what needs a GPU or a browser

Verified under Node (`npm run build`, `npm test`, `npm run smoke`):

- `src/pdf/chunker.ts` chunking and tokenization.
- `src/vector/tfjs_index.ts` cosine index over L2-normalized vectors.
- `src/chat/rag.ts` prompt building, citation dedupe, answer tidy.
- `src/model/webgpu_detect.ts` capability probe and its wasm fallback. Under Node there is no `navigator.gpu`, so the probe reports `hasWebGpu: false` and a `wasm-simd` backend rather than throwing.
- The production `vite build` bundle, including the Web Worker and the pdf.js worker asset.

Needs a real WebGPU browser and a GPU (NOT covered by the Node smoke):

- Actual embedding with `all-MiniLM-L6-v2`.
- Actual Phi-3-mini token generation.
- pdf.js decoding a real PDF file from a `File` input.
- The React app end to end (`npm run dev`, then open the served page in a Chromium-family browser with WebGPU enabled).

To try the real app: `npm run dev`, open the printed URL in a WebGPU-capable browser, drop in a PDF, and ask a question. The first visit downloads model weights (order of ~1 GB for the int4 3.8B model) and caches them.

## Deployment considerations

Whatever static host serves the app has to set:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

These are required for SharedArrayBuffer, which is required for threaded wasm, which is required for the wasm fallback to be useful. GitHub Pages cannot set these directly; a CDN or proxy layer is needed. See `docs/webgpu_notes.md`. The dev and preview servers in `vite.config.ts` already set both headers.

## Caveats

- **First visit is slow.** Model weights for a 3.8B int4 model are on the order of ~1 GB packed.
- **Small model.** Phi-3-mini is very good for its size but is not GPT-4. Expect confident-sounding wrong answers on adversarial questions.
- **GPU memory.** Devices with less than ~4 GB dedicated VRAM often fail to allocate the KV cache for long contexts. Reduce max new tokens or use a smaller model (Qwen2.5-0.5B, Llama-3.2-1B).
- **Scanned PDFs.** No OCR. If your PDF is a scan, pdf.js returns no text. Run it through an OCR pass first.
- **Browser support.** Chromium-family desktop is the primary target. Firefox needs the wasm fallback. Safari needs a WebGPU flag.

## License

MIT. See `LICENSE`.
