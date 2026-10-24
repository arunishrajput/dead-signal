import { describe, expect, it } from 'vitest';
import type { BackendInput } from './backend';
import { selectBackend } from './backend';

const BOTH: BackendInput['caps'] = { webgpu: true, webgl2: true, wasm: true, gpu: null };
const NO_WEBGPU: BackendInput['caps'] = { ...BOTH, webgpu: false };

describe('selectBackend', () => {
  it('prefers WebGPU in auto mode when an adapter exists', () => {
    expect(selectBackend({ flag: undefined, setting: 'auto', caps: BOTH })).toEqual({
      ok: true,
      backend: 'webgpu',
      source: 'auto',
      fellBack: false,
    });
  });

  it('picks WebGL in auto mode without WebGPU', () => {
    expect(selectBackend({ flag: undefined, setting: 'auto', caps: NO_WEBGPU })).toMatchObject({
      ok: true,
      backend: 'webgl',
      fellBack: false,
    });
  });

  it('skips a software (fallback) WebGPU adapter in auto mode', () => {
    const caps = {
      ...BOTH,
      gpu: {
        vendor: 'google',
        architecture: 'swiftshader',
        description: '',
        isFallbackAdapter: true,
      },
    };
    expect(selectBackend({ flag: undefined, setting: 'auto', caps })).toMatchObject({
      backend: 'webgl',
    });
  });

  it('lets the flag override the setting', () => {
    expect(selectBackend({ flag: 'webgl', setting: 'webgpu', caps: BOTH })).toMatchObject({
      backend: 'webgl',
      source: 'flag',
    });
  });

  it('uses the setting when no flag is given', () => {
    expect(selectBackend({ flag: undefined, setting: 'webgl', caps: BOTH })).toMatchObject({
      backend: 'webgl',
      source: 'setting',
    });
  });

  it('falls back to WebGL when WebGPU is requested but unavailable', () => {
    expect(selectBackend({ flag: 'webgpu', setting: 'auto', caps: NO_WEBGPU })).toEqual({
      ok: true,
      backend: 'webgl',
      source: 'flag',
      fellBack: true,
    });
  });

  it('reports what is missing when the game cannot run', () => {
    const caps = { webgpu: false, webgl2: false, wasm: false, gpu: null };
    expect(selectBackend({ flag: undefined, setting: 'auto', caps })).toEqual({
      ok: false,
      missing: ['graphics', 'wasm'],
    });
  });

  it('runs on WebGPU alone when WebGL2 is missing', () => {
    const caps = { ...BOTH, webgl2: false };
    expect(selectBackend({ flag: 'webgl', setting: 'auto', caps })).toMatchObject({
      backend: 'webgpu',
      fellBack: true,
    });
  });
});
