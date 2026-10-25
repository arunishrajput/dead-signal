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
 * listener that subscribes late is first told about every chunk already shown.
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
      shown.set(key(data.cx, data.cz), data);
      for (const listener of listeners) listener.apply(data);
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
