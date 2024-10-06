// WebGPU capability detection. Runs cheaply, no model load, no allocations.
// Returns a normalized report the app can act on: use WebGPU, fall back to
// wasm (SIMD or scalar), or refuse if the browser cannot do either.

export type Backend = 'webgpu' | 'wasm-simd' | 'wasm';

export interface WebGpuReport {
  backend: Backend;
  hasWebGpu: boolean;
  adapterInfo?: {
    vendor?: string;
    architecture?: string;
    device?: string;
  };
  limits?: {
    maxBufferSize?: number;
    maxStorageBufferBindingSize?: number;
  };
  reason?: string;
}

// Feature-detect WebGPU without actually initializing a device unless asked.
export async function detectWebGpu(opts: { requestDevice?: boolean } = {}): Promise<WebGpuReport> {
  const nav = (typeof navigator !== 'undefined' ? navigator : undefined) as
    | (Navigator & { gpu?: { requestAdapter: () => Promise<GPUAdapter | null> } })
    | undefined;

  if (!nav || !nav.gpu) {
    return {
      backend: hasWasmSimd() ? 'wasm-simd' : 'wasm',
      hasWebGpu: false,
      reason: 'navigator.gpu missing',
    };
  }

  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) {
      return {
        backend: hasWasmSimd() ? 'wasm-simd' : 'wasm',
        hasWebGpu: false,
        reason: 'no adapter returned',
      };
    }
    const info = (adapter as unknown as { info?: GPUAdapterInfo }).info;
    const limits = adapter.limits;
    if (opts.requestDevice) {
      try {
        await adapter.requestDevice();
      } catch (e) {
        return {
          backend: 'wasm-simd',
          hasWebGpu: false,
          reason: 'device request failed: ' + (e instanceof Error ? e.message : String(e)),
        };
      }
    }
    return {
      backend: 'webgpu',
      hasWebGpu: true,
      adapterInfo: info
        ? {
            vendor: info.vendor,
            architecture: info.architecture,
            device: info.device,
          }
        : undefined,
      limits: {
        maxBufferSize: limits.maxBufferSize,
        maxStorageBufferBindingSize: limits.maxStorageBufferBindingSize,
      },
    };
  } catch (e) {
    return {
      backend: hasWasmSimd() ? 'wasm-simd' : 'wasm',
      hasWebGpu: false,
      reason: 'adapter probe threw: ' + (e instanceof Error ? e.message : String(e)),
    };
  }
}

// Rough SIMD probe. onnxruntime-web also probes; we only care to pick a label.
export function hasWasmSimd(): boolean {
  try {
    // 4-byte v128.const test module.
    const bytes = new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253,
      15, 253, 98, 11,
    ]);
    return typeof WebAssembly !== 'undefined' && WebAssembly.validate(bytes);
  } catch {
    return false;
  }
}
