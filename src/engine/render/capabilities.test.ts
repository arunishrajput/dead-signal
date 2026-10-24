import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CapabilityProbes } from './capabilities';
import { detectCapabilities } from './capabilities';

function fakeAdapter(isFallbackAdapter = false): GPUAdapter {
  const info = { vendor: 'apple', architecture: 'metal-3', description: '', isFallbackAdapter };
  // Only `info` is read; the rest of GPUAdapter is irrelevant to detection.
  return { info } as unknown as GPUAdapter;
}

function probes(overrides: Partial<CapabilityProbes> = {}): CapabilityProbes {
  return {
    requestAdapter: () => Promise.resolve(fakeAdapter()),
    hasWebGL2: () => true,
    hasWasm: () => true,
    hasPointerLock: () => true,
    hasAudio: () => true,
    deviceMemoryGb: () => 8,
    ...overrides,
  };
}

describe('detectCapabilities', () => {
  afterEach(() => vi.useRealTimers());

  it('reports every capability and the adapter identity', async () => {
    expect(await detectCapabilities(probes())).toEqual({
      webgpu: true,
      webgl2: true,
      wasm: true,
      pointerLock: true,
      audio: true,
      gpu: { vendor: 'apple', architecture: 'metal-3', description: '', isFallbackAdapter: false },
      deviceMemoryGb: 8,
    });
  });

  it('treats a missing navigator.gpu as no WebGPU', async () => {
    const caps = await detectCapabilities(probes({ requestAdapter: null }));
    expect(caps.webgpu).toBe(false);
    expect(caps.gpu).toBeNull();
  });

  it('treats a null adapter or a rejected request as no WebGPU', async () => {
    expect(
      (await detectCapabilities(probes({ requestAdapter: () => Promise.resolve(null) }))).webgpu,
    ).toBe(false);
    const rejecting = probes({ requestAdapter: () => Promise.reject(new Error('blocked')) });
    expect((await detectCapabilities(rejecting)).webgpu).toBe(false);
  });

  it('gives up on an adapter request that never settles', async () => {
    vi.useFakeTimers();
    const hanging = probes({ requestAdapter: () => new Promise<GPUAdapter | null>(() => {}) });
    const pending = detectCapabilities(hanging, 500);
    await vi.advanceTimersByTimeAsync(500);
    expect((await pending).webgpu).toBe(false);
  });

  it('reports a throwing probe as unavailable instead of failing', async () => {
    const caps = await detectCapabilities(
      probes({
        hasWebGL2: () => {
          throw new Error('context creation failed');
        },
      }),
    );
    expect(caps.webgl2).toBe(false);
    expect(caps.wasm).toBe(true);
  });
});
