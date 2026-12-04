import type { Pacing, ScareClass } from '@content/tuning/director';
import { DIRECTOR_TUNING as T } from '@content/tuning/director';
import { createRng } from '@engine/procgen/rng';
import { describe, expect, it } from 'vitest';
import { createDeathLog, createScareLog } from './deaths';
import type { DirectorInputs, DirectorProfile, DirectorRequest, ScareOption } from './director';
import { createDirector, OPEN_PROFILE } from './director';

const option = (id: string, cls: ScareClass, o: Partial<ScareOption> = {}): ScareOption => ({
  id,
  class: cls,
  major: cls === 'jump',
  cooldownS: 300,
  weight: 1,
  requires: [],
  forbids: [],
  storyOnly: false,
  ...o,
});

/** A launch-sized library: every class, a few majors, a context-bound and a story-only one. */
const LIBRARY: ScareOption[] = [
  ...['crying', 'tin-roof', 'dog-stops', 'bell', 'whistle', 'chains'].map((id) =>
    option(`ambient:${id}`, 'ambient'),
  ),
  option('env:door-slam', 'environmental', { major: true }),
  option('env:lights-die', 'environmental', { major: true }),
  option('env:fan', 'environmental', { requires: ['interior'] }),
  option('env:radio-on', 'environmental'),
  option('env:thunder', 'environmental'),
  option('app:sharda', 'apparition'),
  option('app:child', 'apparition'),
  option('app:listener', 'apparition'),
  option('app:reflection', 'apparition'),
  option('psych:location', 'audio-psych'),
  option('psych:steps', 'audio-psych'),
  option('obj:moved', 'object-memory'),
  option('obj:photo', 'object-memory'),
  option('obj:chai', 'object-memory'),
  option('jump:tree', 'jump'),
  option('jump:pyre', 'jump'),
  option('jump:pco', 'jump', { requires: ['poi:dhaba'] }),
  option('meta:dial', 'meta', { weight: 0.2 }),
  option('story:third-call', 'audio-psych', { storyOnly: true }),
];
const BY_ID = new Map(LIBRARY.map((o) => [o.id, o]));

const BASE: DirectorInputs = {
  fear01: 0.1,
  hallucinationPerMin: 0,
  creatureM: Number.POSITIVE_INFINITY,
  chased: false,
  dark: true,
  safe: false,
  night: true,
  story: 0,
  blocked: false,
  mercy: false,
  deaths: 0,
  tags: new Set(['night', 'dark', 'outdoors']),
  chudailAbroad: false,
  chudailM: Number.POSITIVE_INFINITY,
  navReady: true,
  bpm: 70,
  alone: true,
  pishachZone: false,
  packAbroad: false,
  chudailZone: true,
};

type Log = { atS: number; pacing: Pacing; req: DirectorRequest };

/**
 * A synthetic night: the player's fear answers each scare and fades; the Chudail comes when asked
 * (the navmesh is ready a few seconds after it's wanted), roams far, and an exact hint in Peak
 * starts a 15 s chase; she leaves when the threat withdraws. A document is read 480–540 s.
 */
function simulate(seconds: number, seed: number, profile?: DirectorProfile) {
  const rng = createRng('director-test', seed);
  const d = createDirector({ tuning: T, scares: LIBRARY, rand: () => rng.next() });
  if (profile) d.setProfile(profile);
  const dt = 1 / T.tickHz;
  const log: Log[] = [];
  const timeIn: Record<Pacing, number> = { relax: 0, build: 0, peak: 0, fade: 0 };
  let fear = 0.1;
  let abroad = false;
  let chaseLeftS = 0;
  let navWantedAtS = Number.POSITIVE_INFINITY;
  const out: DirectorRequest[] = [];
  for (let k = 0; k < seconds * T.tickHz; k++) {
    const nowS = k * dt;
    const blocked = nowS >= 480 && nowS < 540;
    chaseLeftS = Math.max(0, chaseLeftS - dt);
    fear = 0.1 + (fear - 0.1) * Math.exp(-dt / 15) + (chaseLeftS > 0 ? 0.04 * dt : 0);
    out.length = 0;
    d.step(
      {
        ...BASE,
        fear01: Math.min(1, fear),
        hallucinationPerMin: fear > 0.4 ? 1 : 0,
        blocked,
        chased: chaseLeftS > 0,
        creatureM: abroad ? (chaseLeftS > 0 ? 6 : 80) : Number.POSITIVE_INFINITY,
        chudailAbroad: abroad,
        chudailM: abroad ? 80 : Number.POSITIVE_INFINITY,
        navReady: nowS - navWantedAtS >= 4,
      },
      dt,
      out,
    );
    timeIn[d.view.pacing] += dt;
    for (const req of out) {
      log.push({ atS: d.view.clockS, pacing: d.view.pacing, req });
      if (req.kind === 'scare') fear += BY_ID.get(req.id)?.major ? 0.35 : 0.15;
      if (req.kind === 'want-nav') navWantedAtS = req.on ? nowS : Number.POSITIVE_INFINITY;
      if (req.kind === 'spawn') abroad = true;
      if (req.kind === 'hint' && req.precise) chaseLeftS = 15;
      if (req.kind === 'withdraw' && chaseLeftS === 0) abroad = false;
    }
  }
  return { d, log, timeIn };
}

describe('the Horror Director (GDD §9)', () => {
  it('a profile’s relaxScale shortens the calm (P18.7: the last night builds the pressure)', () => {
    const total = 20 * 60;
    const relax = (relaxScale: number) => {
      let sum = 0;
      for (const seed of [1, 2, 3, 4]) {
        sum += simulate(total, seed, { ...OPEN_PROFILE, relaxScale }).timeIn.relax;
      }
      return sum;
    };
    expect(relax(0.5)).toBeLessThan(relax(1) * 0.8);
  });

  for (const seed of [1, 2, 3, 4]) {
    it(`paces a 20-minute night in rhythm within its budgets (seed ${seed})`, () => {
      const total = 20 * 60;
      const { log, timeIn } = simulate(total, seed);
      const share = (p: Pacing): number => timeIn[p] / total;
      // Expected: Relax ~90 s, Build ~120, Peak ~40 (+ a chase), Fade 30 a cycle.
      expect(share('relax')).toBeGreaterThan(0.2);
      expect(share('relax')).toBeLessThan(0.45);
      expect(share('build')).toBeGreaterThan(0.25);
      expect(share('build')).toBeLessThan(0.55);
      expect(share('peak')).toBeGreaterThan(0.06);
      expect(share('peak')).toBeLessThan(0.25);
      expect(share('fade')).toBeGreaterThan(0.05);
      expect(share('fade')).toBeLessThan(0.18);

      // The cycle's order and each state's length.
      const changes = log.flatMap((l) =>
        l.req.kind === 'pacing' ? [{ atS: l.atS, ...l.req }] : [],
      );
      expect(changes.filter((c) => c.to === 'peak').length).toBeGreaterThanOrEqual(3);
      const next: Record<Pacing, Pacing[]> = {
        relax: ['build', 'peak'],
        build: ['peak'],
        peak: ['fade'],
        fade: ['relax'],
      };
      let enteredAt = 0;
      for (const c of changes) {
        expect(next[c.from]).toContain(c.to);
        const len = c.atS - enteredAt;
        const bounds = T.pacing[c.from];
        const slack = 1 / T.tickHz + 1e-6;
        if (c.from === 'relax' && c.reason === 'time') {
          expect(len).toBeGreaterThanOrEqual(bounds.minS - slack);
          expect(len).toBeLessThanOrEqual(bounds.maxS + slack);
        }
        if (c.from === 'build') expect(len).toBeLessThanOrEqual(bounds.maxS + slack);
        if (c.from === 'peak') {
          expect(len).toBeGreaterThanOrEqual(bounds.minS - slack);
          expect(len).toBeLessThanOrEqual(T.pacing.peakWhileChasedMaxS + slack);
        }
        if (c.from === 'fade') expect(len).toBeCloseTo(bounds.minS, 0);
        enteredAt = c.atS;
      }

      const scares = log.flatMap((l) =>
        l.req.kind === 'scare' ? [{ atS: l.atS, pacing: l.pacing, ...l.req }] : [],
      );
      expect(scares.length).toBeGreaterThan(10);
      let lastJump = Number.NEGATIVE_INFINITY;
      let lastMajor = Number.NEGATIVE_INFINITY;
      const lastById = new Map<string, number>();
      for (const sc of scares) {
        const o = BY_ID.get(sc.id);
        if (!o) throw new Error(sc.id);
        // Not in the first 20 s, not while the document is open, none in Fade.
        expect(sc.atS).toBeGreaterThanOrEqual(T.scares.afterLoadS);
        expect(sc.atS >= 480 && sc.atS < 540).toBe(false);
        expect(sc.pacing).not.toBe('fade');
        expect(T.scares.classes[sc.pacing]).toContain(o.class);
        expect(o.storyOnly).toBe(false);
        // Context: the interior fan and the PCO face never play outdoors on the road.
        expect(o.requires.every((tag) => BASE.tags.has(tag))).toBe(true);
        // The same scare never within 20 min (or its own cooldown).
        const prev = lastById.get(sc.id);
        if (prev !== undefined) expect(sc.atS - prev).toBeGreaterThanOrEqual(T.scares.repeatS);
        lastById.set(sc.id, sc.atS);
        if (o.class === 'jump') {
          expect(sc.pacing).toBe('peak');
          expect(sc.atS - lastJump).toBeGreaterThanOrEqual(T.scares.jumpEveryS);
          lastJump = sc.atS;
        }
        if (o.major) {
          expect(sc.atS - lastMajor).toBeGreaterThanOrEqual(T.scares.majorGapS);
          lastMajor = sc.atS;
        }
      }
      // At most one jump scare per Peak.
      let jumps = 0;
      for (const l of log) {
        if (l.req.kind === 'pacing' && l.req.to === 'peak') jumps = 0;
        if (l.req.kind === 'scare' && BY_ID.get(l.req.id)?.class === 'jump') {
          jumps++;
          expect(jumps).toBe(1);
        }
      }

      // The Chudail: the navmesh is wanted before she's asked for, at night, in Build or Peak.
      const spawns = log.filter((l) => l.req.kind === 'spawn');
      expect(spawns.length).toBeGreaterThan(0);
      for (const sp of spawns) {
        expect(['build', 'peak']).toContain(sp.pacing);
        const wanted = log.filter((l) => l.req.kind === 'want-nav' && l.atS <= sp.atS);
        const lastWant = wanted[wanted.length - 1]?.req;
        expect(lastWant).toEqual({ kind: 'want-nav', on: true });
      }
      // Each Fade withdraws the threat; Peak's exact hint started chases.
      expect(log.filter((l) => l.req.kind === 'withdraw').length).toBe(
        changes.filter((c) => c.to === 'fade').length,
      );
      expect(log.some((l) => l.req.kind === 'hint' && l.req.precise)).toBe(true);
      expect(log.some((l) => l.req.kind === 'hint' && !l.req.precise)).toBe(true);
    });
  }

  it('rests longer under mercy (×1.5 Relax)', () => {
    const rng = createRng('director-mercy', 1);
    const d = createDirector({ tuning: T, scares: LIBRARY, rand: () => rng.next() });
    const out: DirectorRequest[] = [];
    const lengths: number[] = [];
    for (let k = 0; k < 3600 * T.tickHz; k++) {
      out.length = 0;
      d.step({ ...BASE, mercy: true, deaths: 2 }, 1 / T.tickHz, out);
      if (out.some((r) => r.kind === 'pacing' && r.to === 'relax')) lengths.push(d.view.stateLenS);
    }
    expect(lengths.length).toBeGreaterThan(5);
    for (const len of lengths) {
      expect(len).toBeGreaterThanOrEqual(T.pacing.relax.minS * T.mercy.relaxScale);
      expect(len).toBeLessThanOrEqual(T.pacing.relax.maxS * T.mercy.relaxScale);
    }
  });

  it('answers the story: lock, a scripted state, reserved and queued scares', () => {
    const rng = createRng('director-story', 1);
    const d = createDirector({ tuning: T, scares: LIBRARY, rand: () => rng.next() });
    const out: DirectorRequest[] = [];
    const run = (seconds: number, i: Partial<DirectorInputs> = {}): void => {
      for (let k = 0; k < seconds * T.tickHz; k++) d.step({ ...BASE, ...i }, 1 / T.tickHz, out);
    };
    d.lock(true);
    run(400);
    expect(out).toEqual([]);
    expect(d.view.pacing).toBe('relax');
    d.lock(false);
    d.script('peak');
    run(300);
    expect(d.view.pacing).toBe('peak');
    d.script(null);
    run(200);
    expect(d.view.pacing).not.toBe('peak');
    // Reserved ambient scares are never chosen; a queued story scare plays at once, once.
    d.reserve(LIBRARY.filter((o) => o.class === 'ambient').map((o) => o.id));
    d.script('relax');
    out.length = 0;
    run(600);
    expect(out.some((r) => r.kind === 'scare' && r.id.startsWith('ambient:'))).toBe(false);
    d.queue('story:third-call');
    out.length = 0;
    run(1, { blocked: true });
    expect(out.some((r) => r.kind === 'scare')).toBe(false);
    run(1);
    expect(out.filter((r) => r.kind === 'scare')).toEqual([
      { kind: 'scare', id: 'story:third-call', hallucination: false, story: true },
    ]);
  });

  it('brings no Chudail by day, at a shrine or while she is abroad, and waits after she left', () => {
    const rng = createRng('director-spawn', 1);
    const d = createDirector({ tuning: T, scares: [], rand: () => rng.next() });
    const out: DirectorRequest[] = [];
    d.script('build');
    const run = (seconds: number, i: Partial<DirectorInputs> = {}): void => {
      for (let k = 0; k < seconds * T.tickHz; k++) d.step({ ...BASE, ...i }, 1 / T.tickHz, out);
    };
    run(60, { night: false });
    run(60, { safe: true });
    expect(out.some((r) => r.kind === 'spawn')).toBe(false);
    run(1);
    expect(out.filter((r) => r.kind === 'spawn').length).toBe(1);
    out.length = 0;
    run(30, { chudailAbroad: true, chudailM: 80 });
    expect(out.some((r) => r.kind === 'spawn')).toBe(false);
    run(T.chudail.respawnS - 1);
    expect(out.some((r) => r.kind === 'spawn')).toBe(false);
    run(2);
    expect(out.some((r) => r.kind === 'spawn')).toBe(true);
    // Spawns that fail are retried while the navmesh stays wanted (no flicker of the demand).
    out.length = 0;
    for (let k = 0; k < 60 * T.tickHz; k++) {
      const before = out.length;
      d.step(BASE, 1 / T.tickHz, out);
      if (out.slice(before).some((r) => r.kind === 'spawn')) d.spawnFailed();
    }
    expect(out.filter((r) => r.kind === 'want-nav')).toEqual([]);
    expect(out.filter((r) => r.kind === 'spawn').length).toBe(60 / T.chudail.retryS);
  });

  it('saves and loads its clock, state, budgets and history', () => {
    const { d } = simulate(900, 7);
    const saved = structuredClone(d.save());
    const rng = createRng('director-load', 1);
    const e = createDirector({ tuning: T, scares: LIBRARY, rand: () => rng.next() });
    e.load(saved);
    expect(e.view).toMatchObject({
      clockS: d.view.clockS,
      pacing: d.view.pacing,
      stateS: d.view.stateS,
      lastMajorAtS: d.view.lastMajorAtS,
      lastJumpAtS: d.view.lastJumpAtS,
      sinceLoadS: 0,
    });
    for (const o of LIBRARY) expect(e.playedAt(o.id)).toBe(d.playedAt(o.id));
    expect(JSON.parse(JSON.stringify(saved))).toEqual(saved);
  });
});

describe('the death log (mercy, GDD §9 "Adaptive")', () => {
  it('turns mercy on for 5 min after 2 deaths within 10 min', () => {
    const log = createDeathLog();
    const min = 60_000;
    log.record(0);
    expect(log.mercy(1 * min, T.mercy)).toBe(false);
    log.record(11 * min);
    // 11 min apart: too far apart.
    expect(log.mercy(11 * min, T.mercy)).toBe(false);
    log.record(15 * min);
    expect(log.count(15 * min, T.mercy.windowS)).toBe(2);
    expect(log.mercy(15 * min, T.mercy)).toBe(true);
    expect(log.mercy(19.9 * min, T.mercy)).toBe(true);
    expect(log.mercy(20.1 * min, T.mercy)).toBe(false);
    log.clear();
    expect(log.count(20 * min, T.mercy.windowS)).toBe(0);
  });
});

describe('the Director sends a Nishi (GDD §7.9)', () => {
  const nishis = (out: DirectorRequest[]): number => out.filter((r) => r.kind === 'nishi').length;
  const rig = () => {
    const rng = createRng('director-nishi', 1);
    const d = createDirector({ tuning: T, scares: [], rand: () => rng.next() });
    const out: DirectorRequest[] = [];
    const run = (seconds: number, i: Partial<DirectorInputs> = {}): void => {
      for (let k = 0; k < seconds * T.tickHz; k++) d.step({ ...BASE, ...i }, 1 / T.tickHz, out);
    };
    return { d, out, run };
  };
  const afraid: Partial<DirectorInputs> = { bpm: 95, alone: true, dark: true, night: true };

  it('to the lonely, in the dark, afraid, in Build or Peak, at most every 4 minutes', () => {
    const { d, out, run } = rig();
    d.script('build');
    run(T.scares.afterLoadS - 1, afraid);
    expect(nishis(out)).toBe(0);
    run(2, afraid);
    expect(nishis(out)).toBe(1);
    run(T.nishi.everyS - 5, afraid);
    expect(nishis(out)).toBe(1);
    run(10, afraid);
    expect(nishis(out)).toBe(2);
  });

  it('never when not alone, safe, lit, calm enough, at rest, or in Relax or Fade', () => {
    for (const i of [
      { alone: false },
      { safe: true },
      { dark: false },
      { bpm: 89 },
      { night: false },
      { blocked: true },
    ] satisfies Partial<DirectorInputs>[]) {
      const { d, out, run } = rig();
      d.script('peak');
      run(120, { ...afraid, ...i });
      expect(nishis(out)).toBe(0);
    }
    for (const pacing of ['relax', 'fade'] as const) {
      const { d, out, run } = rig();
      d.script(pacing);
      run(120, afraid);
      expect(nishis(out)).toBe(0);
    }
  });

  it("counts a call it didn't send (the story's, P14.9) against the interval", () => {
    const { d, out, run } = rig();
    d.script('build');
    run(T.scares.afterLoadS - 1, afraid);
    d.nishiCalled();
    run(T.nishi.everyS - 5, afraid);
    expect(nishis(out)).toBe(0);
    run(10, afraid);
    expect(nishis(out)).toBe(1);
  });

  it('remembers the last one across a save', () => {
    const { d, run } = rig();
    d.script('build');
    run(30, afraid);
    const saved = d.save();
    expect(saved.lastNishiAtS).toBeGreaterThan(0);
    const e = rig();
    e.d.load(saved);
    e.d.script('build');
    e.run(60, afraid);
    expect(nishis(e.out)).toBe(0);
  });
});

describe('the Director brings in a Pishach pack (GDD §8.2)', () => {
  const packs = (out: DirectorRequest[]): number =>
    out.filter((r) => r.kind === 'spawn' && r.creature === 'pishach').length;
  const rig = () => {
    const rng = createRng('director-pack', 1);
    const d = createDirector({ tuning: T, scares: [], rand: () => rng.next() });
    const out: DirectorRequest[] = [];
    const run = (seconds: number, i: Partial<DirectorInputs> = {}): void => {
      for (let k = 0; k < seconds * T.tickHz; k++) d.step({ ...BASE, ...i }, 1 / T.tickHz, out);
    };
    return { d, out, run };
  };

  it('in its zone, in Build or Peak, wanting the navmesh first; once until it has gone', () => {
    const { d, out, run } = rig();
    d.script('build');
    run(T.scares.afterLoadS + 1, { pishachZone: true, chudailAbroad: true, navReady: false });
    expect(packs(out)).toBe(0);
    expect(out.some((r) => r.kind === 'want-nav' && r.on)).toBe(true);
    run(1, { pishachZone: true, chudailAbroad: true });
    expect(packs(out)).toBe(1);
    out.length = 0;
    run(60, { pishachZone: true, chudailAbroad: true, packAbroad: true });
    expect(packs(out)).toBe(0);
    // Gone: not again within its respawn time.
    run(T.pishach.respawnS - 2, { pishachZone: true, chudailAbroad: true });
    expect(packs(out)).toBe(0);
    run(4, { pishachZone: true, chudailAbroad: true });
    expect(packs(out)).toBe(1);
  });

  it('keeps the Chudail off the Pishach’s ground', () => {
    const { d, out, run } = rig();
    d.script('build');
    run(60, { pishachZone: true, chudailZone: false });
    expect(out.some((r) => r.kind === 'spawn' && r.creature === 'chudail')).toBe(false);
    // (Retried every few seconds here: nothing tells this Director a pack came.)
    expect(packs(out)).toBeGreaterThan(0);
  });

  it('never outside its zones, at a shrine, or in Relax', () => {
    for (const [pacing, i] of [
      ['build', { pishachZone: false }],
      ['peak', { pishachZone: true, safe: true }],
      ['relax', { pishachZone: true }],
    ] as const) {
      const { d, out, run } = rig();
      d.script(pacing);
      run(120, { ...i, chudailAbroad: true });
      expect(packs(out)).toBe(0);
    }
  });
});

describe('scares outlive a retry (P14.9)', () => {
  it('a new Director recalls what played before: no repeat, no jump too soon', () => {
    const log = createScareLog();
    log.record('ambient:crying', 0);
    log.record('jump:tree', 30_000);
    log.record('ambient:old', -2_000_000);
    const recalled = log.ago(60_000, T.scares.repeatS);
    expect(Object.keys(recalled).sort()).toEqual(['ambient:crying', 'jump:tree']);
    expect(recalled['jump:tree']).toBeCloseTo(30, 6);
    const rng = createRng('director-recall', 1);
    const d = createDirector({ tuning: T, scares: LIBRARY, rand: () => rng.next() });
    d.recall(recalled);
    expect(d.playedAt('ambient:crying')).toBeCloseTo(-60, 6);
    expect(d.view.lastJumpAtS).toBeCloseTo(-30, 6);
    expect(d.view.lastMajorAtS).toBeCloseTo(-30, 6);
    // In the next ten minutes neither plays again, whatever the pacing.
    const out: DirectorRequest[] = [];
    for (let k = 0; k < 600 * T.tickHz; k++) d.step(BASE, 1 / T.tickHz, out);
    const ids = out.flatMap((r) => (r.kind === 'scare' ? [r.id] : []));
    expect(ids).not.toContain('ambient:crying');
    expect(ids).not.toContain('jump:tree');
  });
});
