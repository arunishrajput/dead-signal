/**
 * Records every frame of a perf run (the perf route, P4.9) for `__DS__.perfRecord`: the frame
 * time, the scheduler's time per phase, draw calls and triangles, then summarizes them as
 * distributions. Unlike `frame-stats` (a rolling 4 s window) it keeps the whole run, so a single
 * hitch anywhere on the route shows. Recording is allocation-free (one Float32Array, sized at
 * `start`); `stop` allocates.
 */

/** A distribution of per-frame values (ms, or counts). Percentiles are nearest-rank. */
export type Distribution = {
  readonly mean: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
};

export type PerfRecording = {
  readonly frames: number;
  readonly durationS: number;
  /** The run outlasted the capacity; later frames were dropped. */
  readonly truncated: boolean;
  readonly frameMs: Distribution;
  /**
   * The mean of each two consecutive frames. Frame timestamps jitter by a millisecond or two
   * around a steady display rate, a late one followed by an early one (8 + 12 ms at 100 Hz), which
   * this cancels; a missed vsync still shows (33 + 17 → 25 ms at 60 Hz). The frame-time budget
   * applies to this one.
   */
  readonly framePairMs: Distribution;
  /** Frames longer than `hitchMs`. */
  readonly hitches: number;
  readonly hitchMs: number;
  /** Scheduler time per phase. */
  readonly phases: Readonly<Record<string, Distribution>>;
  /** All phases but the render phase: the JS systems' CPU time. */
  readonly systemsMs: Distribution;
  readonly drawCalls: Distribution;
  readonly triangles: Distribution;
  /** Per-frame values, rounded to 0.01: `frameMs` and the phases asked for in `stop`. */
  readonly series: Readonly<Record<string, readonly number[]>>;
};

export type PerfRecorder = {
  readonly recording: boolean;
  /** Starts a fresh recording with room for `capacity` frames. */
  start(capacity?: number): void;
  /** One frame: its duration, the ms of each phase (indexed like `phases`), and its counts. */
  record(frameMs: number, phaseMs: ArrayLike<number>, drawCalls: number, triangles: number): void;
  /** Ends the recording and summarizes it, with per-frame series for `seriesPhases`. */
  stop(seriesPhases?: readonly string[]): PerfRecording;
};

/** 10 minutes at 60 fps. */
export const PERF_RECORDER_CAPACITY = 36_000;

const ZERO: Distribution = { mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };

export function distribution(values: ArrayLike<number>): Distribution {
  const count = values.length;
  if (count === 0) return ZERO;
  const sorted = Float64Array.from(values).sort();
  let total = 0;
  for (let i = 0; i < count; i++) total += sorted[i] ?? 0;
  const rank = (q: number): number => sorted[Math.min(count - 1, Math.ceil(count * q) - 1)] ?? 0;
  return {
    mean: total / count,
    p50: rank(0.5),
    p95: rank(0.95),
    p99: rank(0.99),
    max: sorted[count - 1] ?? 0,
  };
}

export function createPerfRecorder(options: {
  /** Phase names, indexed like the `phaseMs` passed to `record`. */
  readonly phases: readonly string[];
  /** The phase that isn't JS systems (render submission). */
  readonly renderPhase: string;
  readonly hitchMs: number;
}): PerfRecorder {
  const { phases, hitchMs } = options;
  const renderIndex = phases.indexOf(options.renderPhase);
  // Per frame: frame ms, each phase's ms, draw calls, triangles.
  const stride = phases.length + 3;
  let data = new Float32Array(0);
  let capacity = 0;
  let count = 0;
  let truncated = false;
  let recording = false;

  const column = (offset: number): Float32Array => {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) out[i] = data[i * stride + offset] ?? 0;
    return out;
  };
  const rounded = (values: Float32Array): number[] =>
    Array.from(values, (v) => Math.round(v * 100) / 100);

  return {
    get recording() {
      return recording;
    },
    start(frames = PERF_RECORDER_CAPACITY) {
      if (frames !== capacity) {
        capacity = frames;
        data = new Float32Array(capacity * stride);
      }
      count = 0;
      truncated = false;
      recording = true;
    },
    record(frameMs, phaseMs, drawCalls, triangles) {
      if (!recording) return;
      if (count >= capacity) {
        truncated = true;
        return;
      }
      const base = count * stride;
      data[base] = frameMs;
      for (let p = 0; p < phases.length; p++) data[base + 1 + p] = phaseMs[p] ?? 0;
      data[base + 1 + phases.length] = drawCalls;
      data[base + 2 + phases.length] = triangles;
      count++;
    },
    stop(seriesPhases = []) {
      recording = false;
      const frame = column(0);
      let durationMs = 0;
      let hitches = 0;
      for (const ms of frame) {
        durationMs += ms;
        if (ms > hitchMs) hitches++;
      }
      const pairs = new Float32Array(Math.max(0, count - 1));
      for (let i = 1; i < count; i++) pairs[i - 1] = ((frame[i] ?? 0) + (frame[i - 1] ?? 0)) / 2;
      const phaseColumns = phases.map((_, p) => column(1 + p));
      const systems = new Float32Array(count);
      phaseColumns.forEach((values, p) => {
        if (p === renderIndex) return;
        for (let i = 0; i < count; i++) systems[i] = (systems[i] ?? 0) + (values[i] ?? 0);
      });
      const series: Record<string, number[]> = { frameMs: rounded(frame) };
      for (const name of seriesPhases) {
        const values = phaseColumns[phases.indexOf(name)];
        if (values) series[name] = rounded(values);
      }
      return {
        frames: count,
        durationS: durationMs / 1000,
        truncated,
        frameMs: distribution(frame),
        framePairMs: distribution(pairs),
        hitches,
        hitchMs,
        phases: Object.fromEntries(
          phases.map((name, p) => [name, distribution(phaseColumns[p] ?? [])]),
        ),
        systemsMs: distribution(systems),
        drawCalls: distribution(column(1 + phases.length)),
        triangles: distribution(column(2 + phases.length)),
        series,
      };
    },
  };
}
