# Browser support matrix

This is what the design targeted. Nothing here has been benchmarked in this repo; there are no run artifacts or timings to quote.

Rough support expectations for the intended stack (transformers.js + WebGPU + wasm SIMD fallback):

- **Chromium desktop (Chrome, Edge)**: primary target. WebGPU is on by default in current versions.
- **Chromium on Android**: WebGPU behind a flag on older builds; on by default in newer ones.
- **Safari 18+ desktop**: WebGPU behind an experimental feature flag.
- **Firefox desktop**: WebGPU in Nightly only. Stable falls back to wasm.
- **Firefox on Android**: no WebGPU; wasm fallback only.
- **Samsung Internet**: no WebGPU; wasm fallback only.

## Known issue patterns to expect

- Chrome on Linux with older Mesa sometimes reports a WebGPU adapter but fails `requestDevice`. The intended design detects this in `webgpu_detect.ts` and downgrades to wasm-simd.
- Older Safari Tech Preview builds hung on FP16 matmul; forcing fp32 works but is slower. The embedder `dtype` in `model/loader.ts` is where you would change it.
- iPad Safari on older versions does not have enough GPU memory for a ~4B int4 model. A smaller model (Qwen2.5-0.5B, Llama-3.2-1B) is the fallback.
- Any browser without SharedArrayBuffer cannot use the multithreaded wasm build, which halves fallback throughput. This is a COOP/COEP hosting issue, not a browser bug.
