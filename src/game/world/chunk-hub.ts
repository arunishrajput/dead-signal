import type { TerrainChunkData } from '@engine/procgen';

/** Something that streams with the terrain's chunks: roads now, scatter next (P5.2). */
export type ChunkListener = {
  /** The chunk's terrain was built: shown for the first time, or again at another LOD. */
  apply(data: TerrainChunkData): void;
  /** The chunk unloaded. */
  unload(cx: number, cz: number): void;
};

/**
 * Where the terrain announces its chunks (ARCHITECTURE §10.2) and other world layers listen. A
 * listener that subscribes late is first told about every chunk already shown. A chunk's scatter
 * comes with its first build only (it doesn't depend on the LOD), so later builds carry the
 * earlier scatter forward: every `apply` has it.
 */
export type ChunkHub = {
  subscribe(listener: ChunkListener): () => void;
  apply(data: TerrainChunkData): void;
  unload(cx: number, cz: number): void;
  /** Unloads every shown chunk (the terrain went away). */
  clear(): void;
  /** Chunks shown now. */
  readonly size: number;
};

export function createChunkHub(): ChunkHub {
  const shown = new Map<string, TerrainChunkData>();
  const listeners = new Set<ChunkListener>();
  const key = (cx: number, cz: number): string => `${cx},${cz}`;
  const unload = (cx: number, cz: number): void => {
    if (!shown.delete(key(cx, cz))) return;
    for (const listener of listeners) listener.unload(cx, cz);
  };
  return {
    subscribe(listener) {
      listeners.add(listener);
      for (const data of shown.values()) listener.apply(data);
      return () => {
        listeners.delete(listener);
      };
    },
    apply(data) {
      const k = key(data.cx, data.cz);
      const previous = shown.get(k);
      const full =
        data.scatter === null && previous?.scatter ? { ...data, scatter: previous.scatter } : data;
      shown.set(k, full);
      for (const listener of listeners) listener.apply(full);
    },
    unload,
    clear() {
      for (const data of [...shown.values()]) unload(data.cx, data.cz);
    },
    get size() {
      return shown.size;
    },
  };
}
