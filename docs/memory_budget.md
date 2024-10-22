# Memory budget

Rough numbers on a 16 GB M2 MacBook Air, Chrome 129, October 2024.

| Item | Steady state | Peak |
|------|--------------|------|
| Phi-3-mini int4 weights (loaded) | ~1.4 GB | ~1.8 GB (during load) |
| KV cache, 2k context | ~180 MB | ~280 MB |
| all-MiniLM-L6-v2 quantized | ~25 MB | ~40 MB |
| Vector index, 10k chunks 384-d | ~16 MB | ~16 MB |
| pdf.js parse of a 200-page PDF | ~40 MB | ~90 MB |
| React tree + jsdom overhead | ~30 MB | ~50 MB |

Rules of thumb the app tries to follow:

- Never hold the raw PDF bytes after extraction. `File` gets released when the reference drops.
- Embed in batches of 16. Larger batches spike WebGPU memory without much throughput win on integrated GPUs.
- Cap context at 4k tokens. Phi-3-mini can technically do 128k but latency and memory make it impractical in the browser.
- Model weights live in OPFS between visits. Freeing them requires an explicit "clear cache" call.

If the tab is killed for OOM, try:

- Close other tabs.
- Reduce chunk overlap in `chunker.ts` (currently 40 tokens).
- Set `dtype: 'q8'` in `model/loader.ts` for the embedder (marginal quality loss, much less memory).
- Fall back to wasm-simd via `?backend=wasm-simd` in the URL if you add that switch.
