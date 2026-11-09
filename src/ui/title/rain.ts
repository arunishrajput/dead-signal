/**
 * Rain on the title's window (P12.5): a cheap, pure simulation the canvas draws. Three kinds of
 * water, all in typed arrays made once (no allocation per frame):
 * - beads: small drops sitting on the glass, which come back a while after a runner takes them;
 * - runners: bigger drops that gather beads as they slide down, in fits and starts (glass holds
 *   a drop until it is heavy enough, then lets it go), leaving a wet trail and the odd bead;
 * - streaks: the rain falling outside, beyond the glass.
 * Positions are in CSS pixels of the glass; a seeded generator keeps it deterministic in tests.
 */

export const RAIN_TUNING = {
  /** Per million square pixels of glass, capped (a 1920 × 800 pane holds ~215 beads). */
  beadsPerMpx: 140,
  runnersPerMpx: 9,
  streaksPerMpx: 70,
  max: { beads: 420, runners: 24, streaks: 160 },
  /** A long frame (a stall, a background tab) never moves water further than this. */
  maxDtS: 0.05,
  bead: { minR: 0.9, maxR: 3.2, respawnS: [0.6, 6] },
  runner: {
    minR: 2.2,
    startMaxR: 4.2,
    /** Gathering stops here: bigger drops just leave the glass sooner. */
    maxR: 7,
    /** A drop's sliding speed grows with its size (px/s at the smallest and the largest). */
    speedPxS: [45, 300],
    /** Chance a new speed is a stop: water clings to dry patches. */
    stallChance: 0.22,
    /** How long a speed holds before the next jolt (s). */
    holdS: [0.08, 0.55],
    /** Seconds before a fallen drop starts again, somewhere new. */
    waitS: [0.3, 5.5],
    /** Beads left behind per second of sliding, and the mass each takes. */
    depositPerS: 2.4,
    /** A trail point every this many pixels of travel. */
    trailStepPx: 7,
  },
  streak: { speedPxS: [760, 1150], lenPx: [14, 38], slant: 0.12 },
} as const;

/** Trail points kept per runner (a ring). */
export const TRAIL = 10;

type Range = readonly [number, number];

export type RainSim = {
  readonly width: number;
  readonly height: number;
  readonly bead: {
    readonly x: Float32Array;
    readonly y: Float32Array;
    readonly r: Float32Array;
    /** Seconds until it forms again; ≤ 0: on the glass. */
    readonly wait: Float32Array;
  };
  readonly runner: {
    readonly x: Float32Array;
    readonly y: Float32Array;
    readonly r: Float32Array;
    readonly vy: Float32Array;
    readonly target: Float32Array;
    readonly hold: Float32Array;
    readonly drift: Float32Array;
    /** Seconds until it starts; > 0: not on the glass. */
    readonly wait: Float32Array;
    readonly travelled: Float32Array;
    /** `TRAIL` points per runner, oldest overwritten first; `trailHead` is the next slot. */
    readonly trailX: Float32Array;
    readonly trailY: Float32Array;
    readonly trailHead: Uint8Array;
    readonly trailCount: Uint8Array;
  };
  readonly streak: {
    readonly x: Float32Array;
    readonly y: Float32Array;
    readonly len: Float32Array;
    readonly speed: Float32Array;
  };
  /** A uniform number in [0, 1). */
  readonly random: () => number;
};

/** A small fast seeded generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const within = (random: () => number, [lo, hi]: Range): number => lo + random() * (hi - lo);

/** How many of each fit a pane of this size. */
export function rainCounts(
  width: number,
  height: number,
): { beads: number; runners: number; streaks: number } {
  const mpx = Math.max(0, width * height) / 1e6;
  const { max } = RAIN_TUNING;
  return {
    beads: Math.min(max.beads, Math.round(mpx * RAIN_TUNING.beadsPerMpx)),
    runners: Math.min(max.runners, Math.max(1, Math.round(mpx * RAIN_TUNING.runnersPerMpx))),
    streaks: Math.min(max.streaks, Math.round(mpx * RAIN_TUNING.streaksPerMpx)),
  };
}

/** A pane of rain `width` × `height` (CSS px), already wet: beads everywhere, runners waiting. */
export function createRainSim(width: number, height: number, seed: number): RainSim {
  const random = seededRandom(seed);
  const n = rainCounts(width, height);
  const sim: RainSim = {
    width,
    height,
    bead: {
      x: new Float32Array(n.beads),
      y: new Float32Array(n.beads),
      r: new Float32Array(n.beads),
      wait: new Float32Array(n.beads),
    },
    runner: {
      x: new Float32Array(n.runners),
      y: new Float32Array(n.runners),
      r: new Float32Array(n.runners),
      vy: new Float32Array(n.runners),
      target: new Float32Array(n.runners),
      hold: new Float32Array(n.runners),
      drift: new Float32Array(n.runners),
      wait: new Float32Array(n.runners),
      travelled: new Float32Array(n.runners),
      trailX: new Float32Array(n.runners * TRAIL),
      trailY: new Float32Array(n.runners * TRAIL),
      trailHead: new Uint8Array(n.runners),
      trailCount: new Uint8Array(n.runners),
    },
    streak: {
      x: new Float32Array(n.streaks),
      y: new Float32Array(n.streaks),
      len: new Float32Array(n.streaks),
      speed: new Float32Array(n.streaks),
    },
    random,
  };
  for (let i = 0; i < n.beads; i++) placeBead(sim, i);
  for (let j = 0; j < n.runners; j++) {
    sim.runner.wait[j] = within(random, RAIN_TUNING.runner.waitS);
  }
  const { streak } = RAIN_TUNING;
  for (let k = 0; k < n.streaks; k++) {
    sim.streak.x[k] = random() * width * 1.1 - width * 0.05;
    sim.streak.y[k] = random() * height;
    sim.streak.len[k] = within(random, streak.lenPx);
    sim.streak.speed[k] = within(random, streak.speedPxS);
  }
  return sim;
}

function placeBead(sim: RainSim, i: number): void {
  const { bead } = RAIN_TUNING;
  // Small beads are many: bias the size toward the bottom of the range.
  const t = sim.random();
  sim.bead.x[i] = sim.random() * sim.width;
  sim.bead.y[i] = sim.random() * sim.height;
  sim.bead.r[i] = bead.minR + t * t * (bead.maxR - bead.minR);
  sim.bead.wait[i] = 0;
}

function startRunner(sim: RainSim, j: number): void {
  const { runner } = RAIN_TUNING;
  const { random } = sim;
  const r = sim.runner;
  r.x[j] = random() * sim.width;
  r.y[j] = random() * sim.height * 0.7;
  r.r[j] = within(random, [runner.minR, runner.startMaxR]);
  r.vy[j] = 0;
  r.target[j] = 0;
  r.hold[j] = within(random, runner.holdS);
  r.drift[j] = (random() - 0.5) * 0.6;
  r.wait[j] = 0;
  r.travelled[j] = 0;
  r.trailHead[j] = 0;
  r.trailCount[j] = 0;
  pushTrail(sim, j);
}

function pushTrail(sim: RainSim, j: number): void {
  const r = sim.runner;
  const head = r.trailHead[j] ?? 0;
  r.trailX[j * TRAIL + head] = r.x[j] ?? 0;
  r.trailY[j * TRAIL + head] = r.y[j] ?? 0;
  r.trailHead[j] = (head + 1) % TRAIL;
  r.trailCount[j] = Math.min(TRAIL, (r.trailCount[j] ?? 0) + 1);
}

/** A runner of radius `r` slides at most this fast (px/s). */
export function runnerSpeed(r: number): number {
  const { minR, maxR, speedPxS } = RAIN_TUNING.runner;
  const t = Math.min(1, Math.max(0, (r - minR) / (maxR - minR)));
  return speedPxS[0] + t * (speedPxS[1] - speedPxS[0]);
}

/** Advances the rain by `dtS` seconds (clamped to `RAIN_TUNING.maxDtS`). */
export function stepRain(sim: RainSim, dtS: number): void {
  const dt = Math.min(Math.max(0, dtS), RAIN_TUNING.maxDtS);
  if (dt === 0) return;
  const { random, width, height } = sim;
  const { bead: beadTuning, runner: runnerTuning, streak: streakTuning } = RAIN_TUNING;
  const bead = sim.bead;
  const beads = bead.x.length;

  for (let i = 0; i < beads; i++) {
    const w = bead.wait[i] ?? 0;
    if (w > 0) {
      bead.wait[i] = w - dt;
      if (w - dt <= 0) placeBead(sim, i);
    }
  }

  const run = sim.runner;
  for (let j = 0; j < run.x.length; j++) {
    const waiting = run.wait[j] ?? 0;
    if (waiting > 0) {
      run.wait[j] = waiting - dt;
      if (waiting - dt <= 0) startRunner(sim, j);
      continue;
    }
    let r = run.r[j] ?? runnerTuning.minR;
    // Stick and slip: the drop holds a speed for a moment, then jolts to another (or stops).
    let hold = (run.hold[j] ?? 0) - dt;
    if (hold <= 0) {
      hold = within(random, runnerTuning.holdS);
      run.target[j] =
        random() < runnerTuning.stallChance ? 0 : runnerSpeed(r) * (0.45 + random() * 0.55);
      run.drift[j] = Math.max(-1, Math.min(1, (run.drift[j] ?? 0) + (random() - 0.5) * 0.5));
    }
    run.hold[j] = hold;
    const vy = (run.vy[j] ?? 0) + ((run.target[j] ?? 0) - (run.vy[j] ?? 0)) * Math.min(1, dt * 10);
    run.vy[j] = vy;
    const dy = vy * dt;
    const x = (run.x[j] ?? 0) + (run.drift[j] ?? 0) * dy * 0.18;
    const y = (run.y[j] ?? 0) + dy;
    run.x[j] = x;
    run.y[j] = y;

    // Gather the beads it touches: their water joins it (areas add).
    for (let i = 0; i < beads; i++) {
      if ((bead.wait[i] ?? 0) > 0) continue;
      const br = bead.r[i] ?? 0;
      const ddx = (bead.x[i] ?? 0) - x;
      const ddy = (bead.y[i] ?? 0) - y;
      const reach = r + br;
      if (ddx * ddx + ddy * ddy < reach * reach) {
        r = Math.min(runnerTuning.maxR, Math.sqrt(r * r + br * br));
        bead.wait[i] = within(random, beadTuning.respawnS);
      }
    }

    // While sliding, it leaves a little water behind now and then: a free bead, taken out of it.
    if (dy > 0 && random() < runnerTuning.depositPerS * dt) {
      for (let i = 0; i < beads; i++) {
        if ((bead.wait[i] ?? 0) <= 0) continue;
        const left = beadTuning.minR + random() * 0.6;
        bead.x[i] = x + (random() - 0.5) * r;
        bead.y[i] = y - r * 1.5;
        bead.r[i] = left;
        bead.wait[i] = 0;
        r = Math.max(runnerTuning.minR, Math.sqrt(Math.max(0, r * r - left * left)));
        break;
      }
    }
    run.r[j] = r;

    const travelled = (run.travelled[j] ?? 0) + dy;
    if (travelled >= runnerTuning.trailStepPx) {
      run.travelled[j] = 0;
      pushTrail(sim, j);
    } else {
      run.travelled[j] = travelled;
    }

    if (y - r > height) run.wait[j] = within(random, runnerTuning.waitS);
  }

  const streak = sim.streak;
  for (let k = 0; k < streak.x.length; k++) {
    const speed = streak.speed[k] ?? 0;
    const y = (streak.y[k] ?? 0) + speed * dt;
    if (y - (streak.len[k] ?? 0) > height) {
      streak.y[k] = -random() * height * 0.25;
      streak.x[k] = random() * width * 1.1 - width * 0.05;
    } else {
      streak.y[k] = y;
      streak.x[k] = (streak.x[k] ?? 0) + speed * streakTuning.slant * dt;
    }
  }
}
