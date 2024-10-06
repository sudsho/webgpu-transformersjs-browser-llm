import { describe, it, expect } from 'vitest';
import { detectWebGpu, hasWasmSimd } from '../src/model/webgpu_detect';

describe('detectWebGpu', () => {
  it('falls back to wasm when navigator.gpu is missing', async () => {
    // jsdom has no navigator.gpu
    const r = await detectWebGpu();
    expect(r.hasWebGpu).toBe(false);
    expect(r.backend === 'wasm' || r.backend === 'wasm-simd').toBe(true);
    expect(r.reason).toMatch(/gpu missing|adapter/);
  });

  it('reports a stable backend label', async () => {
    const r = await detectWebGpu();
    expect(['webgpu', 'wasm-simd', 'wasm']).toContain(r.backend);
  });
});

describe('hasWasmSimd', () => {
  it('returns a boolean without throwing', () => {
    expect(typeof hasWasmSimd()).toBe('boolean');
  });
});
