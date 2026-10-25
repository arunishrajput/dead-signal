import { describe, expect, it } from 'vitest';
import type { ChunkWant, StreamerOptions, StreamingFocus } from './chunk-streamer';
import { createChunkStreamer } from './chunk-streamer';

type Job = {
  readonly cx: number;
  readonly cz: number;
  readonly want: ChunkWant;
  readonly signal: AbortSignal;
  resolve(): void;
  reject(error: unknown): void;
};

/**
 * A 16 × 16 grid of 64 m chunks (±512 m) with hooks that record everything. Jobs resolve only
 * when the test says so; `apply` costs `buildCostMs` on the fake clock.
 */
function harness(overrides: Partial<StreamerOptions<string>> = {}) {
  let time = 0;
  const jobs: Job[] = [];
  /** Every chunk `generate` was called for, in order. */
  const history: string[] = [];
  const applied: string[] = [];
  const unloaded: string[] = [];
  const droppedColliders: string[] = [];
  const errors: string[] = [];
  const state = { buildCostMs: 0.5 };
  const streamer = createChunkStreamer<string>({
    chunksPerSide: 16,
    chunkSizeM: 64,
    halfExtentM: 512,
    // Thresholds sit off the 32 m / 96 m chunk-edge distances seen from a chunk centre, so a
    // neighbour is never exactly on one.
    radii: {
      loadM: 160,
      loadHysteresisM: 64,
      lodM: [24, 90],
      lodHysteresisM: 16,
      colliderM: 24,
      colliderHysteresisM: 32,
    },
    budget: { buildsPerFrame: 1, budgetMs: 1.5, maxInFlight: 3 },
    priority: { viewBonusM: 40, moveBonusM: 20, colliderBonusM: 100 },
    hooks: {
      generate: (cx, cz, want, signal) =>
        new Promise<string>((resolve, reject) => {
          history.push(`${cx},${cz}`);
          jobs.push({
            cx,
            cz,
            want,
            signal,
            resolve: () => resolve(`${cx},${cz}@${want.lod}${want.collider ? 'c' : ''}`),
            reject,
          });
        }),
      apply: (_cx, _cz, data) => {
        time += state.buildCostMs;
        applied.push(data);
      },
      dropCollider: (cx, cz) => droppedColliders.push(`${cx},${cz}`),
      unload: (cx, cz) => unloaded.push(`${cx},${cz}`),
      onError: (cx, cz) => errors.push(`${cx},${cz}`),
    },
    now: () => time,
    retryDelayMs: 1000,
    ...overrides,
  });
  const at = (x: number, z: number, view: readonly [number, number] = [0, 0]): StreamingFocus => ({
    x,
    z,
    viewX: view[0],
    viewZ: view[1],
    moveX: 0,
    moveZ: 0,
  });
  /** Resolves every pending job, lets the promises settle, then runs `frames` updates. */
  const finishJobs = async (focus: StreamingFocus, frames = 1): Promise<void> => {
    for (const job of jobs.splice(0)) if (!job.signal.aborted) job.resolve();
    await Promise.resolve();
    await Promise.resolve();
    for (let f = 0; f < frames; f++) streamer.update(focus);
  };
  /** Runs updates and resolves jobs until everything wanted is built. */
  const settle = async (focus: StreamingFocus): Promise<void> => {
    for (let i = 0; i < 400 && !(streamer.settled(1e9) && jobs.length === 0); i++) {
      streamer.update(focus);
      await finishJobs(focus);
    }
  };
  return {
    streamer,
    jobs,
    history,
    applied,
    unloaded,
    droppedColliders,
    errors,
    state,
    at,
    finishJobs,
    settle,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe('chunk streamer', () => {
  it('requests the chunk under the focus first, with a collider at LOD 0', () => {
    const h = harness();
    // (16, 16) sits inside chunk (8, 8) of the 16 × 16 grid.
    h.streamer.update(h.at(16, 16));
    expect(h.jobs).toHaveLength(3);
    expect(h.jobs[0]).toMatchObject({ cx: 8, cz: 8, want: { lod: 0, collider: true } });
    expect(h.streamer.stateOf(8, 8)).toBe('generating');
  });

  it('loads a round area with coarser LODs further out', async () => {
    const h = harness();
    await h.settle(h.at(32, 32));
    const stats = h.streamer.stats();
    // Chunks whose nearest point is within 160 m of (32, 32), the middle of chunk (8, 8).
    let expected = 0;
    for (let cz = 0; cz < 16; cz++) {
      for (let cx = 0; cx < 16; cx++) {
        const dx = Math.max(cx * 64 - 512 - 32, 0, 32 - (cx * 64 - 512 + 64));
        const dz = Math.max(cz * 64 - 512 - 32, 0, 32 - (cz * 64 - 512 + 64));
        if (Math.hypot(dx, dz) <= 160) expected++;
      }
    }
    expect(stats.chunks.active).toBe(expected);
    expect(h.streamer.shownOf(8, 8)).toEqual({ lod: 0, collider: true });
    expect(h.streamer.shownOf(9, 8)).toEqual({ lod: 1, collider: false }); // 32 m away
    expect(h.streamer.shownOf(10, 8)).toEqual({ lod: 2, collider: false }); // 96 m away
    expect(stats.colliders).toBe(1);
  });

  it('builds at most one chunk per update', async () => {
    const h = harness();
    h.streamer.update(h.at(16, 16));
    await h.finishJobs(h.at(16, 16));
    expect(h.streamer.stats().builtLastUpdate).toBe(1);
    expect(h.streamer.stats().chunks.generated).toBe(2);
    h.streamer.update(h.at(16, 16));
    expect(h.streamer.stats().chunks.generated).toBe(1);
  });

  it('stops starting builds once the frame budget is spent', async () => {
    const h = harness({ budget: { buildsPerFrame: 10, budgetMs: 1.5, maxInFlight: 6 } });
    h.state.buildCostMs = 0.8;
    h.streamer.update(h.at(16, 16));
    await h.finishJobs(h.at(16, 16));
    // 0.8 ms per build: the second build ends at 1.6 ms, so a third doesn't start.
    expect(h.streamer.stats().builtLastUpdate).toBe(2);
    expect(h.streamer.stats().buildMsLastUpdate).toBeCloseTo(1.6, 9);
  });

  it('never runs more jobs than maxInFlight', async () => {
    const h = harness();
    h.streamer.update(h.at(16, 16));
    h.streamer.update(h.at(16, 16));
    expect(h.jobs).toHaveLength(3);
    expect(h.streamer.stats().inFlight).toBe(3);
    await h.finishJobs(h.at(16, 16));
    expect(h.jobs).toHaveLength(3);
  });

  it('prefers chunks ahead of the view among equally near ones', () => {
    const h = harness({ budget: { buildsPerFrame: 1, budgetMs: 1.5, maxInFlight: 2 } });
    // The focus chunk first (collider), then the neighbour ahead (+x).
    h.streamer.update(h.at(32, 32, [1, 0]));
    expect(h.jobs.map((j) => [j.cx, j.cz])).toEqual([
      [8, 8],
      [9, 8],
    ]);
  });

  it('cancels jobs and unloads chunks that fall out of range', async () => {
    const h = harness();
    await h.settle(h.at(32, 32));
    h.streamer.update(h.at(32 + 600, 32));
    expect(h.unloaded).toContain('8,8');
    expect(h.unloaded).toContain('5,8');
    expect(h.streamer.stateOf(8, 8)).toBe('unloaded');
    // New jobs for the new area; cancelling one drops it without a build.
    const job = h.jobs[0];
    if (!job) throw new Error('no job');
    h.streamer.update(h.at(32, 32));
    expect(job.signal.aborted).toBe(true);
    await h.finishJobs(h.at(32, 32), 3);
    expect(h.applied.some((a) => a.startsWith(`${job.cx},${job.cz}@`))).toBe(false);
    expect(h.streamer.stats().cancelled).toBeGreaterThan(0);
  });

  it('keeps showing the old LOD until the new one is built', async () => {
    const h = harness();
    await h.settle(h.at(32, 32));
    // Walk 80 m east: chunk (9, 8) comes within the LOD-0 radius.
    h.streamer.update(h.at(112, 32));
    expect(h.streamer.stateOf(9, 8)).not.toBe('active');
    expect(h.streamer.shownOf(9, 8)).toEqual({ lod: 1, collider: false });
    await h.settle(h.at(112, 32));
    expect(h.streamer.shownOf(9, 8)).toEqual({ lod: 0, collider: true });
  });

  it('drops a collider at once when its chunk moves out of the collider radius', async () => {
    const h = harness();
    await h.settle(h.at(32, 32));
    expect(h.streamer.shownOf(8, 8)?.collider).toBe(true);
    // Chunk (8, 8) spans x 0–64 m: from x = −88 it is 88 m away, past 24 + 32 m.
    h.streamer.update(h.at(-88, 32));
    expect(h.droppedColliders).toContain('8,8');
    expect(h.streamer.shownOf(8, 8)?.collider).toBe(false);
  });

  it('does not thrash walking back and forth along a chunk boundary', async () => {
    const h = harness();
    await h.settle(h.at(0, 32)); // x = 0 is the boundary between chunks 7 and 8
    const before = { built: h.streamer.stats().built, unloads: h.unloaded.length };
    for (let i = 0; i < 40; i++) {
      const x = i % 2 === 0 ? -6 : 6;
      await h.settle(h.at(x, 32 + (i % 4)));
    }
    const after = h.streamer.stats();
    expect(h.unloaded.length - before.unloads).toBe(0);
    expect(after.built - before.built).toBeLessThanOrEqual(2);
  });

  it('retries a failed chunk after a pause', async () => {
    const h = harness({ budget: { buildsPerFrame: 1, budgetMs: 1.5, maxInFlight: 1 } });
    const focus = h.at(16, 16);
    h.streamer.update(focus);
    h.jobs.shift()?.reject(new Error('boom'));
    await Promise.resolve();
    await Promise.resolve();
    expect(h.errors).toEqual(['8,8']);
    expect(h.streamer.stats().failed).toBe(1);
    for (let i = 0; i < 3; i++) await h.finishJobs(focus);
    // Other chunks went ahead while it waited.
    expect(h.history.filter((c) => c === '8,8')).toHaveLength(1);
    expect(h.history.length).toBeGreaterThan(1);
    h.advance(1000);
    await h.finishJobs(focus);
    expect(h.history.at(-1)).toBe('8,8');
  });

  it('reports itself settled once everything nearby is built', async () => {
    const h = harness();
    h.streamer.update(h.at(16, 16));
    expect(h.streamer.settled(100)).toBe(false);
    await h.settle(h.at(16, 16));
    expect(h.streamer.settled(100)).toBe(true);
  });

  it('snapshots states with collider flags', async () => {
    const h = harness();
    await h.settle(h.at(32, 32));
    const snap = h.streamer.snapshot(new Uint8Array(256));
    expect(snap[8 * 16 + 8]).toBe(4 + 8); // active + collider
    expect(snap[8 * 16 + 9]).toBe(4);
    expect(snap[0]).toBe(0);
  });

  it('unloads everything on dispose', async () => {
    const h = harness();
    await h.settle(h.at(32, 32));
    const active = h.streamer.stats().chunks.active;
    h.streamer.dispose();
    expect(h.unloaded).toHaveLength(active);
    expect(h.streamer.stats().chunks.unloaded).toBe(256);
  });
});
