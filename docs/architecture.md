# Architecture

Design sketch. Everything is intended to run in one browser tab. There is no backend.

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

Ownership boundaries:

- Main thread: React tree, file input, chat UI, vector index (fast enough in JS).
- Web Worker: transformers.js pipeline calls. Owns the ONNX runtime session and the WebGPU device so shader compilation does not block the UI.

Retrieval:

- One embedder pipeline (all-MiniLM-L6-v2, 384-d, quantized).
- Cosine similarity over L2-normalized vectors reduces to a dot product.
- Top-k with per-page dedup so a heavily-repeated passage does not crowd out the second-best source.

Generation:

- Intended target: an int4 Phi-3-mini class model exposed via transformers.js `text-generation`. The default model id in `loader.ts` was picked from a repo name that does not resolve on Hugging Face; a real deployment would pin a known-good id.
- WebGPU when available. Wasm SIMD fallback otherwise (much slower).
- Prompt built with the phi chat template inline so it is unit-testable.
