# WebGPU notes

## Enabling WebGPU

- Chrome 121+ ships WebGPU on desktop by default. Older Chrome needs the origin trial or `chrome://flags/#enable-unsafe-webgpu`.
- Edge same story.
- Firefox behind `dom.webgpu.enabled` in Nightly through 2024. Not stable yet.
- Safari 17.4+ under the "WebGPU" experimental feature. Improved substantially in Tech Preview builds.

## COOP/COEP

For threaded wasm + SharedArrayBuffer we serve the app with:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

`vite.config.ts` sets these for both `dev` and `preview`. Static hosts need to set them at the CDN layer (Netlify: `_headers`, Cloudflare Pages: `_headers`, GitHub Pages: not supported directly, so use a proxy).

## Shader compile jank

First inference on WebGPU compiles a lot of shaders. It can take a few seconds and does briefly block the GPU queue. We do this in a worker so it does not block layout/paint on the main thread. A user-visible progress line ("loading model...") is shown while `init` is in flight.

## Memory limits

- `maxBufferSize` is 128 MB on most consumer GPUs, higher on discrete hardware.
- `maxStorageBufferBindingSize` also caps intermediate tensors.
- Int4 Phi-3-mini weights are around 2.2 GB uncompressed, ~1.4 GB packed. Devices with less than 4 GB dedicated VRAM often OOM during the KV cache warmup for longer contexts.

## Fallback paths

- No `navigator.gpu`: wasm SIMD if available, otherwise plain wasm. The app still runs but generation is slow (single-digit tokens/sec on a laptop).
- Adapter present but `requestDevice` fails: same wasm SIMD fallback. Common on older Intel iGPUs.
