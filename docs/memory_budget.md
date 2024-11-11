# Memory budget

Nothing in this repo has been benchmarked. No memory numbers are quoted here because none have been measured from a running build. What follows is design-time guidance for what the app would need to keep in check if the entry HTML and model id issues were fixed and it were actually run.

Rules of thumb the design tries to follow:

- Never hold the raw PDF bytes after extraction. `File` gets released when the reference drops.
- Embed in batches of 16. Larger batches spike WebGPU memory without much throughput win on integrated GPUs.
- Cap context at 4k tokens. Phi-3-mini can technically do 128k but latency and memory make it impractical in the browser.
- Weights are the dominant cost. A 3.8B int4 model is on the order of ~1 to ~2 GB in memory. The embedder is small (~25 MB quantized). The vector index for tens of thousands of 384-d chunks is on the order of ~10 to ~20 MB.

If the tab is killed for OOM, obvious things to try:

- Close other tabs.
- Reduce chunk overlap in `chunker.ts` (currently 40 tokens).
- Set `dtype: 'q8'` in `model/loader.ts` for the embedder (marginal quality loss, much less memory).
- Fall back to wasm-simd via a URL switch if you add one.
