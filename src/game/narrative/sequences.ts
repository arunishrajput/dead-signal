import type { SequenceDef, SequenceStep } from '@content/schemas/narrative.schema';
import type { Point, StoryPorts } from './actions';
import { runStoryAction } from './actions';
import type { TriggerView } from './triggers';

/** What a sequence reaches beyond the story's actions (P15.3). */
export type SequencePorts = StoryPorts & {
  setTime(hhmm: string): void;
  /** Holds a weather state, or `release`s back to the schedule. */
  setWeather(state: string, blendS: number): void;
  spawn(creature: 'chudail' | 'pishach', at: Point): void;
  /** Sends a creature of that kind (any, without one) away. */
  despawn(creature: 'chudail' | 'pishach' | undefined): void;
  lockDirector(on: boolean): void;
  /** The story's screen fade, 0 clear … 1 black. */
  setFade(value: number): void;
  /** Movement and look input × this (1: none). */
  setSlow(scale: number): void;
  /** Turns the view by these (rad; yaw + left, pitch + up), drained smoothly by the player. */
  nudge(yawRad: number, pitchRad: number): void;
  /** Where the eye is and looks. */
  view(): TriggerView;
  /** Puts the player's feet at `at`, facing `yawDeg` (P17.3). */
  teleport(at: Point, yawDeg: number): void;
  /** Vikram at nine, or himself again (P17.3). */
  setChild(on: boolean): void;
  /**
   * The memory of 1986 on (its people fading over `fadeS`) or off (P17.3); `living` false keeps
   * them shades (fading: freed, P17.5), `lamps` false leaves the lamps as they are.
   */
  setMemory(on: boolean, fadeS: number, living?: boolean, lamps?: boolean): void;
  /** Shows a still figure at a point facing `yawDeg`, or hides it (null) (P17.2–P17.5). */
  figure(figure: string, at: Point | null, yawDeg: number): void;
};

/** Seconds a fade left over after a sequence takes to clear. */
export const FADE_RELEASE_S = 0.8;

/**
 * Steps that last when a sequence is skipped (the rest are moments: voices, looks, fades…). A
 * chained `sequence` lasts too (P17.3: the reveal's memory must still play after a load from
 * mid-reveal): skipped mid-run it queues behind the one ending; skipped whole (a load) it starts
 * after that one's end is reported.
 */
const LASTING = new Set<SequenceStep['do']>([
  'sequence',
  'setFlag',
  'note',
  'tale',
  'take',
  'time',
  'weather',
  'spawn',
  'despawn',
  'teleport',
  'child',
  'memory',
  'figure',
]);

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The yaw and pitch from the view to a point (yaw 0 faces −z, + left; pitch + up). */
export function anglesTo(view: TriggerView, p: Point): { yawRad: number; pitchRad: number } {
  const dx = p.x - view.x;
  const dy = p.y - (view.y + view.eyeM);
  const dz = p.z - view.z;
  return { yawRad: Math.atan2(-dx, -dz), pitchRad: Math.atan2(dy, Math.hypot(dx, dz)) };
}

export type SequenceRunner = {
  /**
   * Starts a sequence, or (P16.8) queues it while another runs: it starts when that one ends
   * (false: unknown, or already running or queued). A queue isn't saved; an abort clears it.
   */
  start(id: string): boolean;
  /** Skips the running one (or `id`, not running: a load found it mid-way) to its end. */
  skip(id?: string): void;
  /** Advances by `dtS` seconds. */
  update(dtS: number): void;
  /** Stops at once and puts everything it changed back (a scene's unmount). */
  abort(): void;
  /** Drops queued sequences whose id matches (not the running one), P18.6. */
  drop(match: (id: string) => boolean): void;
  readonly running: { readonly id: string; readonly t: number } | null;
};

/**
 * The sequence runner (P15.3): steps fire when the timeline reaches them, in order; a `look`
 * eases the view toward its point over its seconds (the player can still turn: first person
 * always), a `fade` ramps linearly, `slow` holds until changed, `director` locks. At the end (or
 * a skip, or an abort) what it changed for the moment goes back: the slowdown, the Director's
 * lock and the look end, a fade clears over `FADE_RELEASE_S`. A skip applies the lasting steps
 * left (flags, notes, time, weather, creatures) and drops the moments.
 */
export function createSequenceRunner(
  defs: readonly SequenceDef[],
  ports: SequencePorts,
  callbacks: {
    readonly onStart?: (id: string) => void;
    readonly onEnd?: (id: string, skipped: boolean) => void;
  } = {},
): SequenceRunner {
  const byId = new Map(defs.map((d) => [d.id, d]));
  let run: {
    def: SequenceDef;
    steps: readonly SequenceStep[];
    t: number;
    next: number;
    look: { point: Point; untilT: number; strength: number; s: number } | null;
    locked: boolean;
    slowed: boolean;
  } | null = null;
  let fade = 0;
  let fadeRamp: { from: number; to: number; t: number; s: number } | null = null;
  /** Sequences asked for while one ran (the tape still playing when the phone is lifted). */
  const queue: string[] = [];

  const setFade = (v: number): void => {
    fade = v;
    ports.setFade(v);
  };
  /** Runs a step; the moments (look, slow, director) only inside a run. */
  const exec = (step: SequenceStep): void => {
    switch (step.do) {
      case 'look': {
        const point = ports.point(step.target);
        if (run && point) {
          run.look = { point, untilT: run.t + step.s, strength: step.strength, s: step.s };
        }
        return;
      }
      case 'slow':
        if (!run) return;
        run.slowed = step.scale < 1;
        ports.setSlow(step.scale);
        return;
      case 'fade':
        fadeRamp = { from: fade, to: step.to, t: 0, s: step.s };
        if (step.s === 0) {
          setFade(step.to);
          fadeRamp = null;
        }
        return;
      case 'time':
        ports.setTime(step.hhmm);
        return;
      case 'weather':
        ports.setWeather(step.state, step.blendS);
        return;
      case 'spawn': {
        const at = ports.point(step.target);
        if (at) ports.spawn(step.creature, at);
        return;
      }
      case 'despawn':
        ports.despawn(step.creature);
        return;
      case 'director':
        if (!run) return;
        run.locked = step.lock;
        ports.lockDirector(step.lock);
        return;
      case 'teleport': {
        const to = ports.point(step.target);
        if (to) ports.teleport(to, step.yawDeg);
        return;
      }
      case 'child':
        ports.setChild(step.on);
        return;
      case 'memory':
        ports.setMemory(step.on, step.fadeS, step.living, step.lamps);
        return;
      case 'figure':
        ports.figure(
          step.figure,
          step.show && step.target ? ports.point(step.target) : null,
          step.yawDeg,
        );
        return;
      default:
        runStoryAction(step, ports);
    }
  };
  const finish = (skipped: boolean): void => {
    if (!run) return;
    const { def, locked, slowed } = run;
    run = null;
    if (slowed) ports.setSlow(1);
    if (locked) ports.lockDirector(false);
    if (skipped) {
      fadeRamp = null;
      if (fade !== 0) setFade(0);
    } else if (fade !== 0) {
      fadeRamp = { from: fade, to: 0, t: 0, s: FADE_RELEASE_S };
    }
    callbacks.onEnd?.(def.id, skipped);
    const next = queue.shift();
    if (next !== undefined) runner.start(next);
  };

  const runner: SequenceRunner = {
    start(id) {
      const def = byId.get(id);
      if (!def || run?.def.id === id || queue.includes(id)) return false;
      if (run) {
        queue.push(id);
        return true;
      }
      // Steps in time order; ties keep content order.
      const steps = def.steps
        .map((s, i) => ({ s, i }))
        .sort((a, b) => a.s.at - b.s.at || a.i - b.i)
        .map((x) => x.s);
      run = { def, steps, t: 0, next: 0, look: null, locked: false, slowed: false };
      callbacks.onStart?.(id);
      this.update(0);
      return true;
    },
    skip(id) {
      if (!run && id) {
        const def = byId.get(id);
        if (!def) return;
        for (const step of def.steps)
          if (LASTING.has(step.do) && step.do !== 'sequence') exec(step);
        callbacks.onEnd?.(id, true);
        for (const step of def.steps) if (step.do === 'sequence') exec(step);
        return;
      }
      if (!run) return;
      for (let i = run.next; i < run.steps.length; i++) {
        const step = run.steps[i];
        if (step && LASTING.has(step.do)) exec(step);
      }
      run.next = run.steps.length;
      finish(true);
    },
    update(dtS) {
      if (fadeRamp) {
        fadeRamp.t += dtS;
        const k = fadeRamp.s > 0 ? Math.min(1, fadeRamp.t / fadeRamp.s) : 1;
        setFade(fadeRamp.from + (fadeRamp.to - fadeRamp.from) * k);
        if (k >= 1) fadeRamp = null;
      }
      if (!run) return;
      run.t += dtS;
      while (run && run.next < run.steps.length) {
        const step = run.steps[run.next];
        if (!step || step.at > run.t) break;
        run.next += 1;
        exec(step);
      }
      if (!run) return;
      const look = run.look;
      if (look) {
        if (run.t >= look.untilT) run.look = null;
        else {
          const view = ports.view();
          const want = anglesTo(view, look.point);
          const share = look.strength * Math.min(1, dtS / Math.max(0.05, look.s / 3));
          ports.nudge(
            wrapAngle(want.yawRad - view.yawRad) * share,
            (want.pitchRad - view.pitchRad) * share,
          );
        }
      }
      if (run.t >= run.def.lengthS && run.next >= run.steps.length) finish(false);
    },
    drop(match) {
      for (let i = queue.length - 1; i >= 0; i--) {
        const id = queue[i];
        if (id !== undefined && match(id)) queue.splice(i, 1);
      }
    },
    abort() {
      queue.length = 0;
      if (run) finish(true);
      fadeRamp = null;
      if (fade !== 0) setFade(0);
    },
    get running() {
      return run ? { id: run.def.id, t: run.t } : null;
    },
  };
  return runner;
}
