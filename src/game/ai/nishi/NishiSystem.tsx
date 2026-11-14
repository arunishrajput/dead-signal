import type { NishiVoice } from '@content/tuning/nishi';
import { NISHI_TUNING, NISHI_VOICES } from '@content/tuning/nishi';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { warmInPlace } from '@engine/render/precompile';
import { createApparitionFigures } from '@game/ai/scares/apparition-figures';
import type { RadioPort } from '@game/audio/radio';
import type { GameEventBus } from '@game/events';
import type { PlayerPose } from '@game/player/pose';
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Group } from 'three/webgpu';
import type { NishiCall } from './nishi';
import { createNishiState, startNishi, stepNishi } from './nishi';

/** What the Director and the story (P15: the Prologue, Night 3, the finale) ask of the Nishi. */
export type NishiApi = {
  /**
   * Calls now (a voice at random, or `voice`); `third` makes it a story moment's sequence of
   * three. False if a call is already under way.
   */
  call(options?: {
    readonly voice?: NishiVoice;
    readonly third?: boolean;
    /** A take doesn't kill (P15.7: the final riddle's story answers `nishi:ended { taken }`). */
    readonly spare?: boolean;
  }): boolean;
  readonly active: boolean;
};

export type NishiSystemProps = {
  readonly events: GameEventBus;
  readonly pose: PlayerPose;
  /** The voice lines play through the radio port's voice system (spatial, at the call). */
  readonly radio: RadioPort;
  /** Where the API is published (the Director's request, the story). */
  readonly port: { current: NishiApi | null };
  readonly rand: () => number;
};

/** Under the player's start while the silhouette's pipelines warm, m. */
const WARM_DEPTH_M = 8;
/** The voice comes from about head height at the call. */
const VOICE_Y = 1.5;

/**
 * The Nishi, the Caller (P14.5, GDD §7.9, §8.3), inside the level: a call sequence (`nishi.ts`)
 * stepped by `ai.nishi` (update, order 62, 20 Hz): each call is the voice's line from its place
 * (`playVoice` at a position) with a fear spike (`scare:triggered`, no stinger) and `nishi:called`;
 * covered ears (`player:ears-covered`) break it; a broken rule takes the player: her silhouette
 * for a single frame where the call came from, a hit, then `player:died` (cause `nishi`; P14.8
 * gives it its sequence). Debug: `__DS__.nishi.{call(voice?, third?), state()}`, `state().nishi`.
 */
export function NishiSystem(props: NishiSystemProps): null {
  const { events, pose, radio, port, rand } = props;
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    const t = NISHI_TUNING;
    const s = createNishiState();
    let nowS = 0;
    let ears = false;
    let flashUntilS = -1;
    let diesAtS = -1;

    // The punishment's silhouette (the apparitions' Sharda), warmed under the start, then hidden.
    const figures = createApparitionFigures();
    const root = new Group();
    root.name = 'nishi';
    const figure = figures.groups.sharda;
    root.add(figure);
    figure.visible = true;
    figure.position.set(pose.x, pose.y - WARM_DEPTH_M, pose.z);
    const cancelWarm = warmInPlace(root, 10, () => {
      if (flashUntilS < 0) figure.visible = false;
    });
    scene.add(root);

    const speak = (call: NishiCall, n: number): void => {
      const pos = { x: call.x, y: pose.y + VOICE_Y, z: call.z };
      const line = t.lines[s.voice][Math.min(n, 2) - 1];
      if (line) radio.current?.voice.playVoice(line, { position: pos });
      events.emit('scare:triggered', { scareId: 'nishi:call', fear: t.callFear, stinger: 'none' });
      events.emit('nishi:called', { voice: s.voice, n, pos });
    };

    // The story's spared call (P15.7): a take ends the call without a death.
    let spare = false;
    const api: NishiApi = {
      call(options = {}) {
        const voice = options.voice ?? NISHI_VOICES[Math.floor(rand() * NISHI_VOICES.length)];
        if (!voice || !startNishi(s, pose, voice, t, rand, nowS, options.third ?? false)) {
          return false;
        }
        spare = options.spare ?? false;
        const first = s.calls[0];
        if (first) speak(first, 1);
        return true;
      },
      get active() {
        return s.phase === 'calling' || s.phase === 'taken';
      },
    };
    port.current = api;

    const removers = [
      scheduler.register({
        id: 'ai.nishi',
        phase: 'update',
        order: 62,
        tickHz: 20,
        enabled: true,
        update: (_ctx, dt) => {
          nowS += dt;
          if (flashUntilS >= 0 && nowS >= flashUntilS) {
            flashUntilS = -1;
            figure.visible = false;
          }
          if (diesAtS >= 0 && nowS >= diesAtS) {
            diesAtS = -1;
            s.phase = 'gone';
            const call = s.calls[s.takenBy];
            events.emit('player:died', {
              cause: 'nishi',
              pos: { x: pose.x, y: pose.y, z: pose.z },
              ...(call ? { from: { x: call.x, y: pose.y, z: call.z } } : {}),
            });
          }
          const e = stepNishi(s, pose, ears, t, rand, nowS);
          if (e === 'called') {
            const call = s.calls[s.calls.length - 1];
            if (call) speak(call, s.calls.length);
          } else if (e === 'taken') {
            const call = s.calls[s.takenBy];
            if (call) {
              // A single frame of her where the voice was, facing the player.
              figure.position.set(call.x, pose.y, call.z);
              figure.rotation.y = Math.atan2(-(pose.x - call.x), -(pose.z - call.z));
              figure.visible = true;
              flashUntilS = nowS + t.flashS;
            }
            events.emit('scare:triggered', {
              scareId: 'nishi:taken',
              fear: t.takenFear,
              stinger: 'hit',
            });
            events.emit('nishi:ended', { how: 'taken' });
            if (!spare) diesAtS = nowS + t.diesAfterS;
          } else if (e === 'survived' || e === 'broken') {
            events.emit('nishi:ended', { how: e });
          }
        },
      }),
      events.on('player:ears-covered', (e) => {
        ears = e.covered;
      }),
      exposeDebug('nishi', {
        call: (voice?: NishiVoice, third = false) =>
          api.call({ ...(voice ? { voice } : {}), third }),
        state: () => ({ ...s, calls: s.calls.map((c) => ({ ...c })) }),
      }),
      exposeDebugState('nishi', () => ({
        phase: s.phase,
        voice: s.voice,
        calls: s.calls.length,
        ended: s.ended,
        lastCall: (() => {
          const c = s.calls[s.calls.length - 1];
          return c ? { x: c.x, z: c.z } : null;
        })(),
      })),
    ];
    return () => {
      for (const remove of removers) remove();
      cancelWarm();
      if (port.current === api) port.current = null;
      root.removeFromParent();
      figures.dispose();
    };
  }, [scheduler, scene, events, pose, radio, port, rand]);

  return null;
}
