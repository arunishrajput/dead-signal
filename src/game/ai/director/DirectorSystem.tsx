import { PISHACH_FROM_NIGHT, PISHACH_TUNING, PISHACH_ZONES } from '@content/creatures/pishach';
import type { Pacing } from '@content/tuning/director';
import { DIRECTOR_TUNING, PACINGS } from '@content/tuning/director';
import { FEAR_TUNING } from '@content/tuning/fear';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerOverlayGraph, registerOverlayLine } from '@engine/debug/overlay';
import { registerDebugFolder } from '@engine/debug/panel';
import type { CreatureRuntime } from '@game/ai/creature-runtime';
import type { FearState } from '@game/ai/fear/fear';
import { fear01, hallucinationPerMin } from '@game/ai/fear/fear';
import type { NishiApi } from '@game/ai/nishi/NishiSystem';
import { spawnPack } from '@game/ai/pishach/pack';
import type { GameTime } from '@game/atmosphere/time';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus } from '@game/events';
import { useLevelEnv } from '@game/level/level-env';
import type { Flashlight } from '@game/player/flashlight';
import type { HideSpots } from '@game/player/hiding';
import type { PlayerPose } from '@game/player/pose';
import type { OverlayStore } from '@game/stores/overlay.store';
import { useEffect } from 'react';
import type { DeathLog, ScareLog } from './deaths';
import type { Director, DirectorInputs, DirectorRequest } from './director';

const directorLog = log.logger('director');

/** The scares as the Director sees them (P14.3's `Scares.tsx`). */
export type ScareService = {
  /** Plays a scare the Director asked for; false when it couldn't happen here. */
  play(id: string, options: { readonly hallucination: boolean; readonly story: boolean }): boolean;
  /** Adds the context only the scares know (`door-near`, `radio-near`…) to `tags`. */
  tags(tags: Set<string>): void;
};

export type DirectorSystemProps = {
  readonly director: Director;
  readonly fear: FearState;
  readonly events: GameEventBus;
  readonly pose: PlayerPose;
  readonly torch: Flashlight;
  readonly time: GameTime;
  readonly weather: Weather;
  readonly overlay: OverlayStore;
  readonly hideSpots: HideSpots;
  readonly creatures: { readonly current: CreatureRuntime | null };
  /** P14.3's scares (null until there is a scare system). */
  readonly scares: { readonly current: ScareService | null };
  readonly deaths: DeathLog;
  /** Scares played, by wall clock: a retry's new Director recalls them (no repeats on dying). */
  readonly scareLog: ScareLog;
  /** The Nishi (P14.5): sent through this. */
  readonly nishi: { readonly current: NishiApi | null };
  /** Uniform [0, 1) (the rough hint's offset). */
  readonly rand: () => number;
};

/** Is the game hour inside a window that may wrap past midnight? */
function activeAt(hour: number, w: { readonly fromHour: number; readonly untilHour: number }) {
  return w.fromHour <= w.untilHour
    ? hour >= w.fromHour && hour < w.untilHour
    : hour >= w.fromHour || hour < w.untilHour;
}

/** Decisions kept for `__DS__.director.since` (a 10-minute playtest makes a few hundred). */
const HISTORY = 2000;

/** Pacing colours for the graph's bands (translucent: the lines stay readable). */
const BANDS: Record<Pacing, string> = {
  relax: 'rgb(60 140 80 / 0.28)',
  build: 'rgb(170 130 40 / 0.28)',
  peak: 'rgb(190 50 40 / 0.35)',
  fade: 'rgb(60 90 170 / 0.28)',
};

/**
 * The Horror Director in play (P14.2, GDD §9), mounted inside the level: `ai.director` (update,
 * order 60, 2 Hz) builds the context (tags: night/day, dark, weather, indoors/outdoors, torch-on,
 * hidden, safe, the POI the player is at), reads fear and the creatures, steps the Director and
 * carries out its asks: pacing (`director:paced`), scares (P14.3's player), the Chudail's spawns
 * (wanting the navmesh first: `LevelEnv.navDemand`), hints, Fade's withdrawal. Deaths feed the
 * mercy (`deaths`, wall clock). Debug: `__DS__.director.{state(), force(pacing | null),
 * lock(on), reserve(ids), release(ids), queue(id), log(), since(n)}`, `state().director`, the Director
 * panel folder, an overlay line and the `director` graph (tension and fear over pacing bands).
 */
export function DirectorSystem(props: DirectorSystemProps): null {
  const { director, fear, events, pose, torch, time, weather, overlay, hideSpots } = props;
  const { creatures, scares, deaths, rand, nishi, scareLog } = props;
  const scheduler = useScheduler();
  const env = useLevelEnv();

  useEffect(() => {
    const t = DIRECTOR_TUNING;
    // What played before a death's retry still counts (the repeat rule, the budgets).
    director.recall(scareLog.ago(Date.now(), t.scares.repeatS));
    const pois = (env.world?.layout.pois ?? []).map((p) => ({
      id: p.id,
      x: p.position[0],
      z: p.position[1],
      r: (p.pad?.radiusM ?? 15) + 10,
    }));
    const tags = new Set<string>();
    const out: DirectorRequest[] = [];
    const recent: string[] = [];
    // Every decision, numbered, for playtests (a ring of the last `HISTORY`).
    const history: string[] = [];
    let decided = 0;
    let mercy = false;
    let deathsNow = 0;
    const note = (line: string): void => {
      recent.push(`${director.view.clockS.toFixed(0)}s ${line}`);
      if (recent.length > 24) recent.shift();
      history.push(line);
      if (history.length > HISTORY) history.shift();
      decided++;
      directorLog.debug(line);
    };
    const inputs: { -readonly [K in keyof DirectorInputs]: DirectorInputs[K] } = {
      fear01: 0,
      hallucinationPerMin: 0,
      creatureM: Number.POSITIVE_INFINITY,
      chased: false,
      dark: false,
      safe: false,
      night: false,
      story: 0,
      blocked: false,
      mercy: false,
      deaths: 0,
      tags,
      chudailAbroad: false,
      chudailM: Number.POSITIVE_INFINITY,
      navReady: false,
      bpm: 0,
      alone: true,
      pishachZone: false,
      packAbroad: false,
      chudailZone: true,
    };

    /** Where a pack comes from: behind the player, `pishach.spawnM` off, on the navmesh. */
    const scratch = { x: 0, y: 0, z: 0 };
    const packPoint = (): { x: number; y: number; z: number } | null => {
      const [lo, hi] = t.pishach.spawnM;
      for (let k = 0; k < 6; k++) {
        const b = pose.yawRad + Math.PI + (rand() - 0.5) * 1.6;
        const d = lo + (hi - lo) * rand();
        scratch.x = pose.x - Math.sin(b) * d;
        scratch.y = pose.y;
        scratch.z = pose.z - Math.cos(b) * d;
        const out = { x: 0, y: 0, z: 0 };
        if (env.nav.closest(scratch, out, 6)) return out;
      }
      return null;
    };

    const apply = (req: DirectorRequest): void => {
      const rt = creatures.current;
      switch (req.kind) {
        case 'pacing':
          note(`${req.from} → ${req.to} (${req.reason})`);
          events.emit('director:paced', { from: req.from, to: req.to, reason: req.reason });
          break;
        case 'scare': {
          const played = scares.current?.play(req.id, req) ?? false;
          scareLog.record(req.id, Date.now());
          note(
            `scare ${req.id}${req.hallucination ? ' (hallucination)' : ''}${played ? '' : ' (unplayed)'}`,
          );
          break;
        }
        case 'spawn': {
          if (req.creature === 'pishach') {
            // A pack, behind the player (out of sight), on the navmesh.
            const at = packPoint();
            const ids = rt && at ? spawnPack(rt, at, rand) : [];
            if (ids.length === 0) director.spawnFailed('pishach');
            note(ids.length > 0 ? `spawned a pack of ${ids.length}` : 'spawn pishach failed');
            break;
          }
          const sim = rt?.spawn(req.creature) ?? null;
          if (!sim) director.spawnFailed();
          note(sim ? `spawned ${sim.id}` : `spawn ${req.creature} failed`);
          break;
        }
        case 'hint': {
          let x = pose.x;
          let z = pose.z;
          if (!req.precise) {
            const a = rand() * Math.PI * 2;
            const r = t.chudail.roughMinM + rand() * (t.chudail.roughM - t.chudail.roughMinM);
            x += Math.cos(a) * r;
            z += Math.sin(a) * r;
          }
          const told = rt?.hint(x, pose.y, z, req.precise) ?? 0;
          note(`hint ${req.precise ? 'exact' : 'rough'} → ${told}`);
          break;
        }
        case 'withdraw':
          note(`withdraw → ${rt?.withdraw() ?? 0}`);
          break;
        case 'want-nav':
          env.navDemand.set('director', req.on);
          break;
        case 'nishi': {
          const called = nishi.current?.call() ?? false;
          note(called ? 'nishi calls' : 'nishi (no caller)');
          break;
        }
      }
    };

    const removers = [
      scheduler.register({
        id: 'ai.director',
        phase: 'update',
        order: 60,
        tickHz: t.tickHz,
        enabled: true,
        update: (_ctx, dt) => {
          const now = Date.now();
          mercy = deaths.mercy(now, t.mercy);
          deathsNow = deaths.count(now, t.mercy.windowS);
          // The context the scares choose by.
          tags.clear();
          tags.add(time.isNight ? 'night' : 'day');
          if (fear.dark) tags.add('dark');
          if (fear.safe) tags.add('safe');
          tags.add(`weather:${weather.target}`);
          if (weather.wetness > 0.3) tags.add('wet');
          tags.add(
            env.ambientVolumes.inside(pose.x, pose.y + 1, pose.z) > 0.5 ? 'indoors' : 'outdoors',
          );
          if (torch.on && torch.charge > 0) tags.add('torch-on');
          if (hideSpots.hidden) tags.add('hidden');
          for (const p of pois) if (Math.hypot(p.x - pose.x, p.z - pose.z) <= p.r) tags.add(p.id);
          scares.current?.tags(tags);
          // The creatures.
          let nearest = Number.POSITIVE_INFINITY;
          let chudailM = Number.POSITIVE_INFINITY;
          let chased = false;
          let abroad = false;
          let pack = false;
          for (const sim of creatures.current?.list() ?? []) {
            const d = Math.hypot(sim.mover.x - pose.x, sim.mover.z - pose.z);
            if (sim.lod === 'near' && d < nearest) nearest = d;
            if (sim.state === 'chase') chased = true;
            if (sim.kind === 'pishach') pack = true;
            if (sim.kind === 'chudail') {
              abroad = true;
              chudailM = Math.min(chudailM, d);
            }
          }
          inputs.fear01 = fear01(fear.bpm, FEAR_TUNING);
          inputs.hallucinationPerMin = hallucinationPerMin(fear.bpm, FEAR_TUNING);
          inputs.creatureM = nearest;
          inputs.chased = chased;
          inputs.dark = fear.dark;
          inputs.safe = fear.safe;
          inputs.night = time.isNight;
          inputs.blocked = overlay.getState().open !== null;
          inputs.mercy = mercy;
          inputs.deaths = deathsNow;
          inputs.chudailAbroad = abroad;
          inputs.chudailM = chudailM;
          inputs.navReady = env.nav.covers(pose.x, pose.z);
          inputs.bpm = fear.bpm;
          inputs.packAbroad = pack;
          const onPishachGround = PISHACH_ZONES.some(
            (z) => Math.hypot(z.x - pose.x, z.z - pose.z) <= z.radiusM,
          );
          inputs.pishachZone =
            onPishachGround &&
            time.night >= PISHACH_FROM_NIGHT &&
            activeAt(time.clock.minuteOfDay / 60, PISHACH_TUNING.activeHours);
          inputs.chudailZone = !onPishachGround;
          inputs.alone = !chased && nearest > t.nishi.aloneM;
          out.length = 0;
          director.step(inputs, dt, out);
          for (const req of out) apply(req);
        },
      }),
      events.on('player:died', () => deaths.record(Date.now())),
      events.on('nishi:called', () => director.nishiCalled()),
      exposeDebug('director', {
        state: () => ({ ...director.view }),
        force: (pacing: Pacing | null) => director.script(pacing),
        lock: (on: boolean) => director.lock(on),
        reserve: (ids: readonly string[]) => director.reserve(ids),
        release: (ids: readonly string[]) => director.release(ids),
        queue: (id: string) => director.queue(id),
        log: () => [...recent],
        /** The decisions from number `n` on (as far as the ring still holds) and the next number. */
        since: (n: number) => {
          const first = decided - history.length;
          return { next: decided, lines: history.slice(Math.max(0, n - first)) };
        },
      }),
      exposeDebugState('director', () => ({
        pacing: director.view.pacing,
        stateS: Math.round(director.view.stateS),
        stateLenS: Math.round(director.view.stateLenS),
        tension: Math.round(director.view.tension * 100) / 100,
        locked: director.view.locked,
        scripted: director.view.scripted,
        mercy,
        deaths: deathsNow,
        tags: [...tags],
        wantNav: director.view.wantNav,
        recent: recent.slice(-8),
      })),
      registerDebugFolder('Director', {
        pacing: {
          kind: 'select',
          options: ['auto', ...PACINGS],
          get: () => director.view.scripted ?? 'auto',
          set: (value) => director.script(value === 'auto' ? null : (value as Pacing)),
        },
        lock: { kind: 'toggle', get: () => director.view.locked, set: (on) => director.lock(on) },
      }),
      registerOverlayLine(
        'director',
        () =>
          `director ${director.view.pacing} ${director.view.stateS.toFixed(0)}/${director.view.stateLenS.toFixed(0)} s` +
          `  tension ${director.view.tension.toFixed(2)}${director.view.locked ? '  LOCKED' : ''}` +
          `${director.view.scripted ? `  scripted ${director.view.scripted}` : ''}${mercy ? '  mercy' : ''}` +
          `  [${[...tags].join(' ')}]`,
      ),
      registerOverlayGraph('director', {
        label: 'director',
        min: 0,
        max: 1,
        guides: [t.pacing.earlyPeakTension],
        series: [
          { name: 'tension', color: '#ffd166', get: () => director.view.tension },
          { name: 'fear', color: '#ff6b5a', get: () => fear01(fear.bpm, FEAR_TUNING) },
        ],
        bands: {
          colors: PACINGS.map((p) => BANDS[p]),
          get: () => PACINGS.indexOf(director.view.pacing),
        },
      }),
    ];
    return () => {
      for (const remove of removers) remove();
      env.navDemand.set('director', false);
    };
  }, [
    scheduler,
    env,
    director,
    fear,
    events,
    pose,
    torch,
    time,
    weather,
    overlay,
    hideSpots,
    creatures,
    scares,
    deaths,
    rand,
    nishi,
    scareLog,
  ]);
  return null;
}
