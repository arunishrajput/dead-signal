import { createAssetRegistry } from '@engine/assets';
import { log } from '@engine/core/log';
import { ASSETS } from '@generated/assets';

const audioLog = log.logger('audio');

export type SoundBank = {
  /** The decoded buffer, or null until it has loaded (or when it failed). */
  get(id: string): AudioBuffer | null;
  /** Is it a built asset at all (P15.8b: a voice line's recording may not exist yet)? */
  has(id: string): boolean;
  /** Fetches and decodes `ids` (once each); resolves when all have settled. */
  load(ids: readonly string[]): Promise<void>;
  /** Frees `ids`' decoded buffers (a later `load` fetches them again; a load in flight is dropped). */
  release(ids: readonly string[]): void;
  readonly loaded: number;
  readonly failed: number;
  dispose(): void;
};

/**
 * Recorded sounds by asset id (P9.5): fetched from the generated registry's URLs and decoded
 * into `AudioBuffer`s for the engine (Opus in WebM, ADR-0004). Unknown ids and failures are
 * logged and stay null: a missing sound is silence, never an error. A failed load is tried again
 * by the next `load` (P18.6).
 */
export function createSoundBank(context: BaseAudioContext): SoundBank {
  const registry = createAssetRegistry(ASSETS, import.meta.env.BASE_URL);
  const buffers = new Map<string, AudioBuffer>();
  const pending = new Map<string, Promise<void>>();
  const controller = new AbortController();
  let failed = 0;

  const decode = async (id: string): Promise<AudioBuffer> => {
    if (!registry.has(id)) throw new Error(`not an asset: ${id}`);
    const record = registry.get(id);
    if (record.type !== 'audio') throw new Error(`not audio: ${id}`);
    const response = await fetch(registry.url(record.url), { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return context.decodeAudioData(await response.arrayBuffer());
  };
  const loadOne = (id: string): Promise<void> => {
    const existing = pending.get(id);
    if (existing) return existing;
    const task: Promise<void> = decode(id)
      .then((buffer) => {
        // Released while it loaded: not wanted any more.
        if (pending.get(id) === task) buffers.set(id, buffer);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        failed += 1;
        audioLog.warn(`sound ${id} unavailable`, error);
        // A later load tries again (P18.6: a network blip lost a voice line for the session).
        if (pending.get(id) === task) pending.delete(id);
      });
    pending.set(id, task);
    return task;
  };

  return {
    get: (id) => buffers.get(id) ?? null,
    has: (id) => registry.has(id),
    load: async (ids) => {
      await Promise.all(ids.map(loadOne));
    },
    release: (ids) => {
      for (const id of ids) {
        buffers.delete(id);
        pending.delete(id);
      }
    },
    get loaded() {
      return buffers.size;
    },
    get failed() {
      return failed;
    },
    dispose: () => {
      controller.abort();
      buffers.clear();
    },
  };
}
