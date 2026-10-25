import { describe, expect, it } from 'vitest';
import type { TerrainSpec } from '../procgen/terrain';
import { createTerrain } from '../procgen/terrain';
import type {
  TerrainChunkData,
  TerrainChunkInit,
  TerrainChunkRequest,
  TerrainGrid,
} from '../procgen/terrain-chunk';
import { generateTerrainChunk, terrainChunkJobs } from '../procgen/terrain-chunk';
import type { JobHandler, PoolRequest } from './worker-host';
import { createWorkerHost } from './worker-host';
import type { WorkerLike } from './worker-pool';
import { createWorkerPool, defaultPoolSize } from './worker-pool';

/**
 * A worker in this thread: the real host and handler, with each message delivered as a later
 * task (like postMessage). `hold` keeps jobs until `release()`, to test cancellation mid-job.
 */
function inProcessWorker<Init, Job, Result>(
  handler: JobHandler<Init, Job, Result>,
  log: { posted: number; terminated: number; hold: boolean; held: (() => void)[] },
): WorkerLike {
  let onMessage: (data: unknown) => void = () => {};
  const host = createWorkerHost(handler, (message) => {
    setTimeout(() => onMessage(message), 0);
  });
  return {
    post: (message) => {
      log.posted++;
      const deliver = () => host(message as PoolRequest<Init, Job>);
      const request = message as PoolRequest<Init, Job>;
      if (log.hold && request.kind === 'job') log.held.push(deliver);
      else setTimeout(deliver, 0);
    },
    listen: (handle) => {
      onMessage = handle;
    },
    terminate: () => {
      log.terminated++;
    },
  };
}

const echo = (fail = false): JobHandler<string, number, string> => {
  let prefix = '';
  return {
    init: (p) => {
      prefix = p;
    },
    run: (n) => {
      if (fail && n < 0) throw new Error(`bad job ${n}`);
      return { result: `${prefix}${n}`, transfer: [] };
    },
  };
};

const newLog = () => ({ posted: 0, terminated: 0, hold: false, held: [] as (() => void)[] });

describe('defaultPoolSize', () => {
  it('uses one worker per spare core, from 1 to 4', () => {
    expect(defaultPoolSize(1)).toBe(1);
    expect(defaultPoolSize(3)).toBe(2);
    expect(defaultPoolSize(12)).toBe(4);
    expect(defaultPoolSize(undefined)).toBe(1);
  });
});

describe('createWorkerPool', () => {
  it('initializes every worker before its jobs and resolves each job with its result', async () => {
    const log = newLog();
    const pool = createWorkerPool<string, number, string>({
      create: () => inProcessWorker(echo(), log),
      size: 2,
    });
    pool.init('job-');
    const results = await Promise.all([1, 2, 3, 4, 5].map((n) => pool.run(n)));
    expect(results).toEqual(['job-1', 'job-2', 'job-3', 'job-4', 'job-5']);
    expect(pool.stats()).toMatchObject({ size: 2, completed: 5, queued: 0, running: 0 });
  });

  it('gives each worker one job at a time and queues the rest', () => {
    const log = newLog();
    log.hold = true;
    const pool = createWorkerPool<string, number, string>({
      create: () => inProcessWorker(echo(), log),
      size: 2,
    });
    for (let n = 0; n < 5; n++) void pool.run(n).catch(() => {});
    expect(pool.stats()).toMatchObject({ running: 2, queued: 3 });
    expect(pool.busy).toBe(5);
    pool.dispose();
  });

  it('drops a queued job when its signal aborts, without running it', async () => {
    const log = newLog();
    log.hold = true;
    const pool = createWorkerPool<string, number, string>({
      create: () => inProcessWorker(echo(), log),
      size: 1,
    });
    pool.init('');
    const first = pool.run(1);
    const controller = new AbortController();
    const second = pool.run(2, { signal: controller.signal });
    controller.abort();
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
    expect(pool.stats()).toMatchObject({ queued: 0, running: 1, cancelled: 1 });
    log.hold = false;
    for (const deliver of log.held.splice(0)) deliver();
    await expect(first).resolves.toBe('1');
    expect(pool.stats().completed).toBe(1);
  });

  it('rejects a running job at once when cancelled and ignores its late result', async () => {
    const log = newLog();
    log.hold = true;
    const pool = createWorkerPool<string, number, string>({
      create: () => inProcessWorker(echo(), log),
      size: 1,
    });
    pool.init('');
    const controller = new AbortController();
    const job = pool.run(7, { signal: controller.signal });
    const next = pool.run(8);
    controller.abort();
    await expect(job).rejects.toMatchObject({ name: 'AbortError' });
    // The worker is still busy with job 7: job 8 waits for its answer.
    expect(pool.stats()).toMatchObject({ running: 1, queued: 1 });
    log.hold = false;
    for (const deliver of log.held.splice(0)) deliver();
    await expect(next).resolves.toBe('8');
    expect(pool.stats()).toMatchObject({ completed: 1, cancelled: 1 });
  });

  it('rejects jobs with an already-aborted signal', async () => {
    const pool = createWorkerPool<string, number, string>({
      create: () => inProcessWorker(echo(), newLog()),
      size: 1,
    });
    await expect(pool.run(1, { signal: AbortSignal.abort() })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('turns a failing job into a rejection and keeps working', async () => {
    const pool = createWorkerPool<string, number, string>({
      create: () => inProcessWorker(echo(true), newLog()),
      size: 1,
    });
    pool.init('');
    await expect(pool.run(-1)).rejects.toThrow(/bad job -1/);
    await expect(pool.run(2)).resolves.toBe('2');
    expect(pool.stats().failed).toBe(1);
  });

  it('terminates its workers and rejects what was pending on dispose', async () => {
    const log = newLog();
    log.hold = true;
    const pool = createWorkerPool<string, number, string>({
      create: () => inProcessWorker(echo(), log),
      size: 2,
    });
    const jobs = [1, 2, 3].map((n) => pool.run(n));
    pool.dispose();
    for (const job of jobs) await expect(job).rejects.toMatchObject({ name: 'AbortError' });
    expect(log.terminated).toBe(2);
    await expect(pool.run(4)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('generates terrain chunks end to end, identical to a direct call (the worker code path)', async () => {
    const spec: TerrainSpec = {
      seed: 11,
      halfExtentM: 128,
      datum: [0, 0],
      bowl: {
        center: [0, 0],
        exponent: 4,
        innerRadiusM: 60,
        outerRadiusM: 128,
        rimHeightsM: [40, 40, 40, 40],
        floorM: -50,
      },
      hills: { amplitudeM: 5, wavelengthM: 80, octaves: 2, gain: 0.5, lacunarity: 2 },
      mountains: { amplitudeM: 10, wavelengthM: 60, octaves: 2, gain: 0.5, lacunarity: 2 },
      detail: { amplitudeM: 0.2, wavelengthM: 6, octaves: 1, gain: 0.5, lacunarity: 2 },
      warp: { amplitudeM: 5, wavelengthM: 100 },
      calm: [],
      ridges: [],
      terraces: [],
      pads: [],
      roads: [],
      embankment: { slope: 1, maxM: 10 },
      channels: [],
      ground: { default: [1, 0, 0, 0], zones: [] },
    };
    const grid: TerrainGrid = { halfExtentM: 128, chunkSizeM: 32, lod0Cells: 16, skirtDepthM: [1] };
    const pool = createWorkerPool<TerrainChunkInit, TerrainChunkRequest, TerrainChunkData>({
      create: () => inProcessWorker(terrainChunkJobs(), newLog()),
      size: 3,
    });
    pool.init({ spec, grid });
    const requests = [0, 1, 2, 3, 4, 5].map((i) => ({
      cx: i,
      cz: 7 - i,
      lod: i % 3,
      collider: i < 2,
    }));
    const chunks = await Promise.all(requests.map((r) => pool.run(r)));
    const terrain = createTerrain(spec);
    chunks.forEach((data, i) => {
      const request = requests[i];
      if (!request) throw new Error('missing request');
      const direct = generateTerrainChunk(terrain, grid, request);
      expect([data.cx, data.cz, data.lod]).toEqual([request.cx, request.cz, request.lod]);
      expect(Array.from(data.positions)).toEqual(Array.from(direct.positions));
      expect(Array.from(data.indices)).toEqual(Array.from(direct.indices));
      expect(data.colliderHeights === null).toBe(!request.collider);
    });
    pool.dispose();
  });
});
