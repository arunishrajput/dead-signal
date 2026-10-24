/**
 * Browser capability detection for the boot screen (ARCHITECTURE §5.1). Deliberately free of
 * three.js imports so it can run in the initial chunk before the game chunk loads.
 */

/** GPU identity from the WebGPU adapter; feeds the quality-tier heuristic. Strings may be empty. */
export type GpuInfo = {
  readonly vendor: string;
  readonly architecture: string;
  readonly description: string;
  /** A software adapter (e.g. SwiftShader): WebGPU works but is far too slow to prefer. */
  readonly isFallbackAdapter: boolean;
};

export type Capabilities = {
  /** A WebGPU adapter was returned within the probe timeout. */
  readonly webgpu: boolean;
  readonly webgl2: boolean;
  /** Required: Rapier physics is WebAssembly. */
  readonly wasm: boolean;
  readonly pointerLock: boolean;
  readonly audio: boolean;
  readonly gpu: GpuInfo | null;
  /** `navigator.deviceMemory` (Chromium only, coarse and capped at 8). */
  readonly deviceMemoryGb: number | null;
};

/** The browser touch points, injectable so the detection logic is unit-testable in Node. */
export type CapabilityProbes = {
  readonly requestAdapter: (() => Promise<GPUAdapter | null>) | null;
  readonly hasWebGL2: () => boolean;
  readonly hasWasm: () => boolean;
  readonly hasPointerLock: () => boolean;
  readonly hasAudio: () => boolean;
  readonly deviceMemoryGb: () => number | null;
};

/**
 * Some drivers never settle `requestAdapter()` (seen with blocklisted GPUs), so the probe gives up
 * after this long and treats WebGPU as unavailable.
 */
export const ADAPTER_PROBE_TIMEOUT_MS = 2000;

// The 8-byte header of an empty WebAssembly module: magic "\0asm" + version 1.
const WASM_HEADER = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

/** Probes backed by the real browser globals. */
export function browserProbes(): CapabilityProbes {
  const gpu = typeof navigator !== 'undefined' ? navigator.gpu : undefined;
  return {
    requestAdapter: gpu ? () => gpu.requestAdapter({ powerPreference: 'high-performance' }) : null,
    hasWebGL2: () => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return false;
      // Release the probe context now instead of waiting for GC: browsers cap live contexts.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return true;
    },
    hasWasm: () => typeof WebAssembly === 'object' && WebAssembly.validate(WASM_HEADER) === true,
    hasPointerLock: () => 'requestPointerLock' in Element.prototype,
    hasAudio: () => typeof AudioContext === 'function',
    deviceMemoryGb: () => {
      // Not in TS's DOM lib: Chromium-only Device Memory API.
      const mem = (navigator as Navigator & { readonly deviceMemory?: unknown }).deviceMemory;
      return typeof mem === 'number' ? mem : null;
    },
  };
}

async function probeAdapter(
  requestAdapter: () => Promise<GPUAdapter | null>,
  timeoutMs: number,
): Promise<GPUAdapter | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    return await Promise.race([requestAdapter().catch(() => null), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Detects everything the game needs. Never throws: a failing probe reports `false`. */
export async function detectCapabilities(
  probes: CapabilityProbes = browserProbes(),
  timeoutMs: number = ADAPTER_PROBE_TIMEOUT_MS,
): Promise<Capabilities> {
  const safe = (probe: () => boolean): boolean => {
    try {
      return probe();
    } catch {
      return false;
    }
  };
  const adapter = probes.requestAdapter
    ? await probeAdapter(probes.requestAdapter, timeoutMs)
    : null;
  const info = adapter?.info;
  return {
    webgpu: adapter !== null,
    webgl2: safe(probes.hasWebGL2),
    wasm: safe(probes.hasWasm),
    pointerLock: safe(probes.hasPointerLock),
    audio: safe(probes.hasAudio),
    gpu: info
      ? {
          vendor: info.vendor,
          architecture: info.architecture,
          description: info.description,
          isFallbackAdapter: info.isFallbackAdapter === true,
        }
      : null,
    deviceMemoryGb: probes.deviceMemoryGb(),
  };
}
