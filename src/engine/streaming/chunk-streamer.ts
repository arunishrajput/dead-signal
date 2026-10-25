/**
 * Chunk streaming (ARCHITECTURE §10.2): decides which chunks of a square grid should exist around
 * a focus point, at which LOD and with or without a collider, generates them off the main thread
 * (`generate`, e.g. the worker pool) in priority order, and builds them on the main thread within
 * a per-frame budget (`apply`). Generic: a chunk's data is whatever `generate` returns.
 *
 * Lifecycle per chunk: unloaded → requested (wanted, waiting for a job slot) → generating (a job
 * runs) → generated (data waits for a build slot) → active (built). A shown chunk whose wanted
 * LOD or collider changes goes through requested → generating → generated again while it keeps
 * showing the old version, so nothing pops out. Unwanted chunks unload at once; their jobs are
 * cancelled and late data is dropped.
 *
 * Distances are from the focus to a chunk's nearest point (0 inside it), so the rings are round.
 * Every radius has hysteresis: a chunk needs to come within the radius to switch on and leave
 * radius + hysteresis to switch off, so walking along a boundary never thrashes.
 */

export const CHUNK_STATES = ['unloaded', 'requested', 'generating', 'generated', 'active'] as const;
export type ChunkState = (typeof CHUNK_STATES)[number];

/** What a chunk should look like: a LOD and whether it carries a collider. */
export type ChunkWant = { readonly lod: number; readonly collider: boolean };

export type StreamingRadii = {
  /** Chunks within this distance load; they unload beyond it plus `loadHysteresisM`. */
  readonly loadM: number;
  readonly loadHysteresisM: number;
  /** LOD i is used up to `lodM[i]`, the last LOD beyond; switches need `lodHysteresisM`. */
  readonly lodM: readonly number[];
  readonly lodHysteresisM: number;
  /** Chunks within this distance get a collider; it goes beyond plus `colliderHysteresisM`. */
  readonly colliderM: number;
  readonly colliderHysteresisM: number;
};

export type StreamingBudget = {
  /** Most chunk builds (`apply` calls) per update. */
  readonly buildsPerFrame: number;
  /** No new build starts once this much main-thread time has gone in an update, ms. */
  readonly budgetMs: number;
  /** Most generation jobs at once (match the worker pool, plus one so it never idles). */
  readonly maxInFlight: number;
};

export type StreamerPriority = {
  /** Meters taken off a chunk's distance when it lies straight ahead of the view. */
  readonly viewBonusM: number;
  /** Meters taken off when it lies straight along the movement. */
  readonly moveBonusM: number;
  /** Meters taken off a chunk that needs a collider (the ground under the player first). */
  readonly colliderBonusM: number;
};

export type StreamerHooks<Data> = {
  /** Generates chunk data for a want; reject (or ignore the signal) when aborted. */
  generate(cx: number, cz: number, want: ChunkWant, signal: AbortSignal): Promise<Data>;
  /** Builds the chunk from data on the main thread, replacing what it showed. */
  apply(cx: number, cz: number, data: Data, want: ChunkWant): void;
  /** Removes just the chunk's collider (it left the collider radius; the mesh stays). */
  dropCollider(cx: number, cz: number): void;
  /** Removes everything the chunk shows. */
  unload(cx: number, cz: number): void;
  /** A generation job failed (not a cancellation). The chunk is retried after a pause. */
  onError?(cx: number, cz: number, error: unknown): void;
};

export type StreamerOptions<Data> = {
  readonly chunksPerSide: number;
  readonly chunkSizeM: number;
  /** The grid covers ±halfExtentM. */
  readonly halfExtentM: number;
  readonly radii: StreamingRadii;
  readonly budget: StreamingBudget;
  readonly priority: StreamerPriority;
  readonly hooks: StreamerHooks<Data>;
  /** Clock for the build budget, ms (default `performance.now`). */
  readonly now?: () => number;
  /** Wait before retrying a failed chunk, ms. */
  readonly retryDelayMs?: number;
};

/** Where the streaming is centred and which way it looks and moves (unit or zero vectors). */
export type StreamingFocus = {
  readonly x: number;
  readonly z: number;
  readonly viewX: number;
  readonly viewZ: number;
  readonly moveX: number;
  readonly moveZ: number;
};

export type StreamerStats = {
  readonly chunks: Readonly<Record<ChunkState, number>>;
  /** Active chunks per LOD. */
  readonly lods: readonly number[];
  readonly colliders: number;
  readonly inFlight: number;
  readonly builtLastUpdate: number;
  /** Main-thread time of the last update's builds, and the most any update took, ms. */
  readonly buildMsLastUpdate: number;
  readonly buildMsMax: number;
  readonly built: number;
  readonly cancelled: number;
  readonly failed: number;
};

export type ChunkStreamer = {
  /** Re-plans wants (when the focus moved or settings changed), starts jobs, runs builds. */
  update(focus: StreamingFocus): void;
  setRadii(radii: StreamingRadii): void;
  setBudget(budget: StreamingBudget): void;
  stateOf(cx: number, cz: number): ChunkState;
  /** What the chunk shows now, or null. */
  shownOf(cx: number, cz: number): ChunkWant | null;
  /** True once every chunk within `radiusM` of the last focus is active as wanted. */
  settled(radiusM: number): boolean;
  /** One byte per chunk (`cz * side + cx`): the state index, +8 with a collider. For overlays. */
  snapshot(out: Uint8Array): Uint8Array;
  stats(): StreamerStats;
  resetMax(): void;
  /** Unloads everything and cancels jobs. */
  dispose(): void;
};

type Chunk<Data> = {
  readonly cx: number;
  readonly cz: number;
  state: ChunkState;
  /** Distance from the last focus to the chunk's nearest point. */
  distanceM: number;
  priority: number;
  want: ChunkWant | null;
  shown: ChunkWant | null;
  /** The want of the running job, or of the data waiting to be built. */
  jobWant: ChunkWant | null;
  controller: AbortController | null;
  data: Data | null;
  retryAt: number;
};

/** Replanning happens when the focus has moved this far (or settings changed). */
const REPLAN_MOVE_M = 2;
const DEFAULT_RETRY_MS = 2000;

const sameWant = (a: ChunkWant | null, b: ChunkWant | null): boolean =>
  a === b || (a !== null && b !== null && a.lod === b.lod && a.collider === b.collider);

/** LOD for a distance, keeping `current` unless the distance is past a threshold ± hysteresis. */
function lodFor(distanceM: number, radii: StreamingRadii, current: number | null): number {
  const { lodM, lodHysteresisM } = radii;
  let lod = 0;
  while (lod < lodM.length && distanceM > (lodM[lod] ?? 0)) lod++;
  if (current === null || current === lod) return lod;
  // Moving to a finer LOD (lower index) needs to be hysteresis inside its threshold; to a
  // coarser one, hysteresis outside the current one.
  if (lod < current) return distanceM <= (lodM[lod] ?? 0) - lodHysteresisM ? lod : current;
  return distanceM > (lodM[current] ?? 0) + lodHysteresisM ? lod : current;
}

export function createChunkStreamer<Data>(options: StreamerOptions<Data>): ChunkStreamer {
  const { chunksPerSide: side, chunkSizeM: size, halfExtentM, hooks, priority } = options;
  const now = options.now ?? (() => performance.now());
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_MS;
  let radii = options.radii;
  let budget = options.budget;

  const chunks: Chunk<Data>[] = [];
  for (let cz = 0; cz < side; cz++) {
    for (let cx = 0; cx < side; cx++) {
      chunks.push({
        cx,
        cz,
        state: 'unloaded',
        distanceM: Number.POSITIVE_INFINITY,
        priority: Number.POSITIVE_INFINITY,
        want: null,
        shown: null,
        jobWant: null,
        controller: null,
        data: null,
        retryAt: 0,
      });
    }
  }
  const buildQueue: Chunk<Data>[] = [];
  let inFlight = 0;
  let replan = true;
  let lastX = Number.NaN;
  let lastZ = Number.NaN;
  let builtLastUpdate = 0;
  let buildMsLastUpdate = 0;
  let buildMsMax = 0;
  let built = 0;
  let cancelled = 0;
  let failed = 0;
  let disposed = false;

  const chunkAt = (cx: number, cz: number): Chunk<Data> | undefined =>
    cx >= 0 && cz >= 0 && cx < side && cz < side ? chunks[cz * side + cx] : undefined;

  const cancelJob = (chunk: Chunk<Data>): void => {
    if (chunk.controller) {
      chunk.controller.abort();
      chunk.controller = null;
      inFlight--;
      cancelled++;
    }
    if (chunk.data !== null) {
      chunk.data = null;
      const at = buildQueue.indexOf(chunk);
      if (at >= 0) buildQueue.splice(at, 1);
    }
    chunk.jobWant = null;
  };

  const settleState = (chunk: Chunk<Data>): void => {
    if (chunk.controller) chunk.state = 'generating';
    else if (chunk.data !== null) chunk.state = 'generated';
    else if (chunk.want === null) chunk.state = chunk.shown ? 'active' : 'unloaded';
    else chunk.state = sameWant(chunk.want, chunk.shown) ? 'active' : 'requested';
  };

  /** Applies a new want: unloads, drops the collider, or marks the chunk for a job. */
  const setWant = (chunk: Chunk<Data>, want: ChunkWant | null): void => {
    if (sameWant(chunk.want, want)) return;
    chunk.want = want;
    if (want === null) {
      cancelJob(chunk);
      if (chunk.shown) {
        hooks.unload(chunk.cx, chunk.cz);
        chunk.shown = null;
      }
    } else {
      if (chunk.jobWant && !sameWant(chunk.jobWant, want)) cancelJob(chunk);
      const shown = chunk.shown;
      if (shown?.collider && !want.collider) {
        hooks.dropCollider(chunk.cx, chunk.cz);
        chunk.shown = { lod: shown.lod, collider: false };
      }
    }
    settleState(chunk);
  };

  const plan = (focus: StreamingFocus): void => {
    const reach = radii.loadM + radii.loadHysteresisM;
    const lo = (v: number): number => Math.max(0, Math.floor((v - reach + halfExtentM) / size));
    const hi = (v: number): number =>
      Math.min(side - 1, Math.floor((v + reach + halfExtentM) / size));
    // Chunks outside the window can only be unwanted.
    for (const chunk of chunks) {
      if (chunk.want === null && chunk.state === 'unloaded') continue;
      const x0 = -halfExtentM + chunk.cx * size;
      const z0 = -halfExtentM + chunk.cz * size;
      if (focus.x >= x0 - reach && focus.x <= x0 + size + reach) {
        if (focus.z >= z0 - reach && focus.z <= z0 + size + reach) continue;
      }
      chunk.distanceM = Number.POSITIVE_INFINITY;
      setWant(chunk, null);
    }
    for (let cz = lo(focus.z); cz <= hi(focus.z); cz++) {
      for (let cx = lo(focus.x); cx <= hi(focus.x); cx++) {
        const chunk = chunkAt(cx, cz);
        if (!chunk) continue;
        const x0 = -halfExtentM + cx * size;
        const z0 = -halfExtentM + cz * size;
        const dx = Math.max(x0 - focus.x, 0, focus.x - (x0 + size));
        const dz = Math.max(z0 - focus.z, 0, focus.z - (z0 + size));
        const d = Math.hypot(dx, dz);
        chunk.distanceM = d;
        const current = chunk.want;
        const loaded = current !== null;
        if (d > (loaded ? radii.loadM + radii.loadHysteresisM : radii.loadM)) {
          setWant(chunk, null);
          continue;
        }
        const lod = lodFor(d, radii, current?.lod ?? null);
        const hadCollider = current?.collider ?? false;
        const collider = d <= radii.colliderM + (hadCollider ? radii.colliderHysteresisM : 0);
        if (!current || current.lod !== lod || current.collider !== collider) {
          setWant(chunk, { lod, collider });
        }
        // Priority: nearer first, then ahead of the view and the movement, colliders first.
        const ccx = x0 + size / 2 - focus.x;
        const ccz = z0 + size / 2 - focus.z;
        const len = Math.hypot(ccx, ccz) || 1;
        const view = Math.max(0, (ccx * focus.viewX + ccz * focus.viewZ) / len);
        const move = Math.max(0, (ccx * focus.moveX + ccz * focus.moveZ) / len);
        const needsCollider = collider && !(chunk.shown?.collider ?? false);
        chunk.priority =
          d -
          priority.viewBonusM * view -
          priority.moveBonusM * move -
          (needsCollider ? priority.colliderBonusM : 0);
      }
    }
  };

  const startJobs = (): void => {
    const time = now();
    while (inFlight < budget.maxInFlight) {
      let best: Chunk<Data> | null = null;
      for (const chunk of chunks) {
        if (chunk.state !== 'requested' || chunk.retryAt > time) continue;
        if (!best || chunk.priority < best.priority) best = chunk;
      }
      if (!best?.want) return;
      const chunk = best;
      const want = best.want;
      const controller = new AbortController();
      chunk.controller = controller;
      chunk.jobWant = want;
      chunk.state = 'generating';
      inFlight++;
      hooks.generate(chunk.cx, chunk.cz, want, controller.signal).then(
        (data) => {
          if (chunk.controller !== controller || disposed) return;
          chunk.controller = null;
          inFlight--;
          chunk.data = data;
          buildQueue.push(chunk);
          settleState(chunk);
        },
        (error: unknown) => {
          if (chunk.controller !== controller || disposed) return;
          chunk.controller = null;
          chunk.jobWant = null;
          inFlight--;
          failed++;
          chunk.retryAt = now() + retryDelayMs;
          hooks.onError?.(chunk.cx, chunk.cz, error);
          settleState(chunk);
        },
      );
    }
  };

  const runBuilds = (): void => {
    const started = now();
    builtLastUpdate = 0;
    while (buildQueue.length > 0 && builtLastUpdate < budget.buildsPerFrame) {
      if (builtLastUpdate > 0 && now() - started >= budget.budgetMs) break;
      // Nearest-priority first among what's ready.
      let pick = 0;
      for (let i = 1; i < buildQueue.length; i++) {
        if ((buildQueue[i]?.priority ?? 0) < (buildQueue[pick]?.priority ?? 0)) pick = i;
      }
      const [chunk] = buildQueue.splice(pick, 1);
      if (!chunk || chunk.data === null || !chunk.jobWant) continue;
      const data = chunk.data;
      const want = chunk.jobWant;
      chunk.data = null;
      chunk.jobWant = null;
      hooks.apply(chunk.cx, chunk.cz, data, want);
      chunk.shown = want;
      // A collider the chunk no longer wants (it moved away while generating) goes at once.
      if (want.collider && chunk.want && !chunk.want.collider) {
        hooks.dropCollider(chunk.cx, chunk.cz);
        chunk.shown = { lod: want.lod, collider: false };
      }
      built++;
      builtLastUpdate++;
      settleState(chunk);
    }
    buildMsLastUpdate = now() - started;
    if (buildMsLastUpdate > buildMsMax) buildMsMax = buildMsLastUpdate;
  };

  return {
    update: (focus) => {
      if (disposed) return;
      if (replan || !(Math.hypot(focus.x - lastX, focus.z - lastZ) < REPLAN_MOVE_M)) {
        plan(focus);
        lastX = focus.x;
        lastZ = focus.z;
        replan = false;
      }
      startJobs();
      runBuilds();
    },
    setRadii: (next) => {
      radii = next;
      replan = true;
    },
    setBudget: (next) => {
      budget = next;
    },
    stateOf: (cx, cz) => chunkAt(cx, cz)?.state ?? 'unloaded',
    shownOf: (cx, cz) => chunkAt(cx, cz)?.shown ?? null,
    settled: (radiusM) => {
      for (const chunk of chunks) {
        if (chunk.distanceM <= radiusM && chunk.want && chunk.state !== 'active') return false;
      }
      return !replan;
    },
    snapshot: (out) => {
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        if (!chunk) continue;
        out[i] = CHUNK_STATES.indexOf(chunk.state) + (chunk.shown?.collider ? 8 : 0);
      }
      return out;
    },
    stats: () => {
      const counts: Record<ChunkState, number> = {
        unloaded: 0,
        requested: 0,
        generating: 0,
        generated: 0,
        active: 0,
      };
      const lods: number[] = [];
      let colliders = 0;
      for (const chunk of chunks) {
        counts[chunk.state]++;
        if (chunk.shown) {
          lods[chunk.shown.lod] = (lods[chunk.shown.lod] ?? 0) + 1;
          if (chunk.shown.collider) colliders++;
        }
      }
      return {
        chunks: counts,
        lods: Array.from(lods, (n) => n ?? 0),
        colliders,
        inFlight,
        builtLastUpdate,
        buildMsLastUpdate,
        buildMsMax,
        built,
        cancelled,
        failed,
      };
    },
    resetMax: () => {
      buildMsMax = 0;
    },
    dispose: () => {
      disposed = true;
      for (const chunk of chunks) {
        cancelJob(chunk);
        if (chunk.shown) hooks.unload(chunk.cx, chunk.cz);
        chunk.shown = null;
        chunk.want = null;
        chunk.state = 'unloaded';
      }
      buildQueue.length = 0;
    },
  };
}
