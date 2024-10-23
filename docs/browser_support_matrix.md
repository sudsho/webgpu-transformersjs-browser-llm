# Browser support matrix

Tested Oct 2024. "Works" means the model loads and produces coherent output on a 10-page test PDF.

| Browser | Version | WebGPU | OPFS | Result |
|---------|---------|--------|------|--------|
| Chrome (desktop) | 129 | yes | yes | works, ~18 tok/s on M2 Air |
| Chrome (Android) | 129 | yes (flag) | yes | works on Pixel 8, ~6 tok/s |
| Edge (desktop) | 129 | yes | yes | works, similar to Chrome |
| Safari | 18.0 | experimental | yes | works with WebGPU feature flag on; wasm fallback otherwise |
| Firefox (desktop) | 131 | Nightly only | yes | wasm fallback only, ~3 tok/s |
| Firefox (Android) | 131 | no | partial | not recommended |
| Samsung Internet | 26 | no | yes | wasm fallback |

## Known issues

- Chrome on Linux with Mesa less than 24.x sometimes reports a WebGPU adapter but fails `requestDevice`. The app detects this and downgrades to wasm-simd.
- Safari 18 Tech Preview 200-ish had a hang on FP16 matmul; forcing fp32 works but is much slower. If you hit this, set the embedder `dtype` to `fp32` in `model/loader.ts`.
- iPad Safari 17 does not have enough GPU memory for Phi-3-mini in most cases. A smaller model (Qwen2.5-0.5B, Llama-3.2-1B) fits.
- Any browser without SharedArrayBuffer cannot use the multithreaded wasm build, which halves fallback throughput. This is a COOP/COEP hosting issue, not a browser bug.
