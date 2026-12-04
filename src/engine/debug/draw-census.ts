/**
 * A census of draw calls (P18.1, debug only): every draw over a few frames, keyed by the pass
 * (the view camera or the shadow map's camera), the object and the material, then averaged per
 * frame. It says which objects make a view's draw count, e.g. a door leaf drawn into three
 * cascades. `DebugTools` feeds it from three's per-draw hook.
 */

/** What a draw is told by name: an object, its material and the camera it draws with. */
export type CensusObject = { readonly name: string; readonly type: string };
export type CensusCamera = { readonly name: string; readonly type: string };

export type CensusRow = {
  /** `view` (the scene camera), `post` (full-screen passes), else `<camera type>#<n>`. */
  readonly pass: string;
  readonly object: string;
  readonly material: string;
  /** Draws a frame (averaged over the census's frames). */
  readonly draws: number;
};

export type DrawCensus = {
  add(object: CensusObject, material: CensusObject, camera: CensusCamera, post: boolean): void;
  /** The rows, most draws first, and the draws a frame per pass. */
  result(frames: number): { rows: CensusRow[]; byPass: Record<string, number>; total: number };
};

export function createDrawCensus(viewCamera: unknown): DrawCensus {
  const passes = new Map<unknown, string>([[viewCamera, 'view']]);
  const counts = new Map<string, number>();
  const label = (camera: CensusCamera): string => {
    let name = passes.get(camera);
    if (!name) {
      name = `${camera.type}#${passes.size}`;
      passes.set(camera, name);
    }
    return name;
  };
  return {
    add(object, material, camera, post) {
      const pass = post ? 'post' : label(camera);
      const key = `${pass}\u0000${object.name || object.type}\u0000${material.name || material.type}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    },
    result(frames) {
      const n = Math.max(1, frames);
      const byPass: Record<string, number> = {};
      let total = 0;
      const rows = [...counts]
        .map(([key, count]) => {
          const [pass = '', object = '', material = ''] = key.split('\u0000');
          const draws = Math.round((count / n) * 10) / 10;
          byPass[pass] = Math.round(((byPass[pass] ?? 0) + count / n) * 10) / 10;
          if (pass !== 'post') total += count / n;
          return { pass, object, material, draws };
        })
        .sort((a, b) => b.draws - a.draws || a.object.localeCompare(b.object));
      return { rows, byPass, total: Math.round(total * 10) / 10 };
    },
  };
}
