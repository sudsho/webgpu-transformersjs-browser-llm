# webgpu-transformersjs-browser-llm

Local-only in-browser LLM Q&A over your own PDFs. transformers.js 3.x + WebGPU on the client, pdf.js for ingest, a small in-memory vector index for retrieval, Phi-3-mini int4 for generation. **Nothing leaves the tab.**

Live demo: <https://sudsho.github.io/webgpu-transformersjs-browser-llm/> (placeholder; deploy to any static host with COOP/COEP headers; see `docs/webgpu_notes.md`).

## Why

Certain content categories cannot legally or contractually be shipped to a hosted LLM API. Medical records, sealed court filings, unredacted financial statements, and internal HR complaints all share that constraint. A hosted RAG stack is easy to build; a hosted RAG stack that satisfies HIPAA, HITRUST, or a bank's model-risk policy is not.

This project takes the other route: run the whole pipeline inside one browser tab. The user drops in PDFs, the browser extracts text, embeds chunks, retrieves top-k, and generates answers with an int4 quantized Phi-3-mini on WebGPU. No server. No egress. If the tab is closed, the data is gone.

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

- **Ingest**: `pdfjs-dist` 4.7 extracts text page-by-page from a `File` object.
- **Chunk**: word-based chunker with a target of ~220 tokens and 40-token overlap. Chunk ids encode `(fileName, page, offset)` so retrieval hits can be shown as clickable citations.
- **Embed**: `Xenova/all-MiniLM-L6-v2` via transformers.js `feature-extraction` pipeline, WebGPU preferred, wasm SIMD fallback. Vectors L2-normalized.
- **Retrieve**: in-memory cosine index (`src/vector/tfjs_index.ts`), no external DB, no IndexedDB. Deduplicated to at most one hit per `(file, page)` pair.
- **Generate**: `Xenova/Phi-3-mini-4k-instruct-onnx-web` int4 via transformers.js `text-generation` pipeline. Chat template inlined for testability.
- **Isolation**: a dedicated Web Worker owns the pipelines so shader compilation and wasm allocation do not stall the UI.
- **Cache**: model weights parked in OPFS so first visit downloads, subsequent visits skip the download.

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
  storage/opfs_cache.ts  model weight cache in OPFS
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
  memory_budget.md
  browser_support_matrix.md
samples/
  hipaa_faq_stub.txt
  lease_snippet_stub.txt
public/index.html
Dockerfile               optional preview image
serve.json               COOP/COEP for `serve`
Makefile                 dev / build / preview / test
ci/test.yml.example      CI template (not activated)
```

## Setup

```
npm install
npm run dev        # http://localhost:5173
```

Or via make:

```
make dev
make test
make build
make preview
```

## Deploy

Any static host works, provided you can set two response headers:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

These are required for SharedArrayBuffer, which is required for threaded wasm, which is required for the wasm fallback to be useful. See `docs/webgpu_notes.md` for host-specific instructions.

For a container preview:

```
make docker
docker run -p 3000:3000 webgpu-browser-llm:local
```

## Caveats

Read these before evaluating output quality.

- **First visit is slow.** Model weights are ~1.4 GB packed. Progress is shown in the status line. Subsequent visits load from OPFS.
- **Small model.** Phi-3-mini is very good for its size but is not GPT-4. Expect confident-sounding wrong answers on adversarial questions. The prompt tries to force citations and abstention on missing sources; the model does not always comply.
- **GPU memory.** Devices with less than ~4 GB dedicated VRAM often fail to allocate the KV cache for long contexts. Reduce max new tokens or use a smaller model (Qwen2.5-0.5B, Llama-3.2-1B).
- **Scanned PDFs.** No OCR. If your PDF is a scan, pdf.js will return no text. Run it through an OCR pass first.
- **Browser support.** Chromium-family desktop is the primary target as of Oct 2024. Firefox uses the wasm fallback. Safari 18 works with the WebGPU flag on. See `docs/browser_support_matrix.md`.
- **No fine-tuning.** This app takes the shipped Phi-3-mini as-is. Improving retrieval quality with domain-specific fine-tuning is out of scope.

## Testing

```
npm test
```

vitest runs the unit tests for chunker, vector index, prompt builder, and WebGPU detection fallback. The tests do not touch the model runtime; the worker and the transformers.js pipelines are intentionally excluded from unit coverage because they require a real WebGPU device or an ORT wasm bundle to be meaningful.

## License

MIT. See `LICENSE`.
