# webgpu-transformersjs-browser-llm

Notes and a code sketch for a local-only in-browser LLM Q&A stack: transformers.js on WebGPU for embeddings and generation, pdf.js for ingest, a small in-memory cosine index for retrieval. Design study, not a runnable app in this checkout.

## Status

This is a design sketch, not a working app. The Vite entry HTML is not wired to the src tree, `tsc -b` currently fails on missing WebGPU type declarations, and the LLM model id in `src/model/loader.ts` was picked from a repo name that does not exist on Hugging Face. Nothing in this repo has been benchmarked; there are no run artifacts. Read it as prose + reference code for the pipeline shape, not as something you can `npm run dev`.

## Motivation

Some content categories cannot legally or contractually be shipped to a hosted LLM API. Medical records, sealed court filings, unredacted financial statements, and internal HR complaints all share that constraint. A hosted RAG stack is easy to build; a hosted RAG stack that satisfies HIPAA, HITRUST, or a bank's model-risk policy is not.

The alternative sketched here is to run the whole pipeline inside one browser tab. The user drops in PDFs, the browser extracts text, embeds chunks, retrieves top-k, and generates answers with an int4 quantized small model on WebGPU. No server. No egress.

## Architecture (as sketched)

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

- **Ingest**: `pdfjs-dist` 4.7 extracts text page-by-page from a `File` object.
- **Chunk**: word-based chunker with a target of ~220 tokens and 40-token overlap. Chunk ids encode `(fileName, page, offset)` so retrieval hits can be shown as clickable citations.
- **Embed**: `Xenova/all-MiniLM-L6-v2` via transformers.js `feature-extraction` pipeline, WebGPU preferred, wasm SIMD fallback. Vectors L2-normalized.
- **Retrieve**: in-memory cosine index, no external DB, no IndexedDB. Deduplicated to at most one hit per `(file, page)` pair.
- **Generate**: intended target was int4 Phi-3-mini via transformers.js `text-generation`. The default id in `loader.ts` points at a Hugging Face repo name that does not resolve; a real deployment would pin a known-good id such as `Xenova/Phi-3-mini-4k-instruct` or `microsoft/Phi-3-mini-4k-instruct-onnx-web`.
- **Isolation**: a dedicated Web Worker owns the pipelines so shader compilation and wasm allocation do not stall the UI.

## Layout

```
src/
  app/App.tsx            main UI + wiring
  chat/ChatWindow.tsx    turn list + input
  chat/CitationChip.tsx  clickable [n] chip
  chat/rag.ts            prompt build + dedupe + tidy (pure)
  model/loader.ts        transformers.js pipeline wrappers
  model/webgpu_detect.ts capability probe + fallback
  pdf/ingest.ts          pdf.js text extraction
  pdf/chunker.ts         chunking (pure)
  vector/tfjs_index.ts   in-memory cosine index (pure)
  workers/model.worker.ts owns transformers.js pipelines
tests/
  chunker.test.ts
  rag.test.ts
  tfjs_index.test.ts
  webgpu_detect.test.ts
docs/
  architecture.md
  webgpu_notes.md
  privacy.md
public/index.html        (currently in public/, not wired as the Vite entry)
```

## What actually works today

The pure logic modules and their unit tests are the runnable part of the repo:

- `src/pdf/chunker.ts` and `tests/chunker.test.ts`
- `src/chat/rag.ts` and `tests/rag.test.ts` (prompt building, citation dedupe, answer tidy)
- `src/vector/tfjs_index.ts` and `tests/tfjs_index.test.ts` (cosine index over L2-normalized vectors)
- `src/model/webgpu_detect.ts` and `tests/webgpu_detect.test.ts` (capability probe)

Running `npx vitest run` from a clean install exercises those. The React app, the Web Worker, and the model pipelines are not covered because they need a real WebGPU device or an ONNX runtime wasm bundle to be meaningful, and the entry HTML for Vite is not in the expected location so `vite build` will not produce a bundle without that fix.

## Deployment considerations (for a future working version)

Whatever static host serves the app has to be able to set:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

These are required for SharedArrayBuffer, which is required for threaded wasm, which is required for the wasm fallback to be useful. GitHub Pages cannot set these directly; a CDN or proxy layer is needed. See `docs/webgpu_notes.md`.

## Caveats you would still hit even with the entry HTML fixed

- **First visit is slow.** Model weights for a 3.8B int4 model are on the order of ~1 GB packed.
- **Small model.** Phi-3-mini is very good for its size but is not GPT-4. Expect confident-sounding wrong answers on adversarial questions.
- **GPU memory.** Devices with less than ~4 GB dedicated VRAM often fail to allocate the KV cache for long contexts. Reduce max new tokens or use a smaller model (Qwen2.5-0.5B, Llama-3.2-1B).
- **Scanned PDFs.** No OCR. If your PDF is a scan, pdf.js will return no text. Run it through an OCR pass first.
- **Browser support.** Chromium-family desktop was the primary target. Firefox needs the wasm fallback. Safari needs a WebGPU flag.
- **No fine-tuning.** Improving retrieval quality with domain-specific fine-tuning is out of scope.

## License

MIT. See `LICENSE`.
