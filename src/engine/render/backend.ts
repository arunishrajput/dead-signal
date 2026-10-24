import type { Capabilities } from './capabilities';

export type Backend = 'webgpu' | 'webgl';
/** The player's renderer setting. */
export type BackendPreference = 'auto' | Backend;

/** A capability the game cannot run without. */
export type MissingCapability = 'graphics' | 'wasm';

export type BackendChoice =
  | {
      readonly ok: true;
      readonly backend: Backend;
      /** What decided it: the `?renderer` flag, the saved setting, or auto-detection. */
      readonly source: 'flag' | 'setting' | 'auto';
      /** The request named the other backend, which this browser can't run. */
      readonly fellBack: boolean;
    }
  | { readonly ok: false; readonly missing: readonly MissingCapability[] };

export type BackendInput = {
  readonly flag: Backend | undefined;
  readonly setting: BackendPreference;
  readonly caps: Pick<Capabilities, 'webgpu' | 'webgl2' | 'wasm' | 'gpu'>;
};

/** Picks the backend: `?renderer` flag > saved setting > auto (ARCHITECTURE §5.2). Pure. */
export function selectBackend({ flag, setting, caps }: BackendInput): BackendChoice {
  // A software WebGPU adapter is slower than ANGLE's WebGL2, so auto mode doesn't count it.
  const webgpuUsable = caps.webgpu && caps.gpu?.isFallbackAdapter !== true;
  const missing: MissingCapability[] = [];
  if (!caps.webgpu && !caps.webgl2) missing.push('graphics');
  if (!caps.wasm) missing.push('wasm');
  if (missing.length > 0) return { ok: false, missing };

  const requested = flag ?? (setting === 'auto' ? undefined : setting);
  const source = flag ? 'flag' : requested ? 'setting' : 'auto';
  if (requested === 'webgpu') {
    return caps.webgpu
      ? { ok: true, backend: 'webgpu', source, fellBack: false }
      : { ok: true, backend: 'webgl', source, fellBack: true };
  }
  if (requested === 'webgl') {
    return caps.webgl2
      ? { ok: true, backend: 'webgl', source, fellBack: false }
      : { ok: true, backend: 'webgpu', source, fellBack: true };
  }
  const backend = webgpuUsable || !caps.webgl2 ? 'webgpu' : 'webgl';
  return { ok: true, backend, source, fellBack: false };
}
