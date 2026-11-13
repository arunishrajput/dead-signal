import { PISHACH_SOUNDS, PISHACH_BODY_TUNING as T } from '@content/creatures/pishach';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug } from '@engine/debug/ds';
import { createRng, hashSeed } from '@engine/procgen/rng';
import { RENDER_LAYERS } from '@engine/render/layers';
import type { GameEventBus } from '@game/events';
import type { ReactElement } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { float } from 'three/tsl';
import type { Bone, BufferGeometry, MeshStandardNodeMaterial, Node } from 'three/webgpu';
import { Group, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three/webgpu';
import type { CreatureBodyPose } from '../body/body-pose';
import type { PishachAnimator } from './body-animator';
import { createPishachAnimator } from './body-animator';
import type { PishachBind } from './body-geometry';
import { createPishachBones, createPishachGeometry } from './body-geometry';
import { createPishachMaterial } from './body-material';
import type { VoiceEmit } from './voice';
import { createPishachVoice } from './voice';

export type PishachBodyProps = {
  /** Written by the creature runtime each frame (before this body's system runs). */
  readonly pose: CreatureBodyPose;
  readonly debugId?: string;
  /** Shared by every Pishach body of a session (not disposed by the body: its programs stay). */
  readonly shared: PishachBodyShared;
};

/** The geometry, material and bind pose every Pishach body draws with (one set per session). */
export type PishachBodyShared = {
  readonly geometry: BufferGeometry;
  readonly material: MeshStandardNodeMaterial;
  readonly bind: PishachBind;
  /** Where its voice goes (`sound:requested`), or null: silent. */
  readonly events: GameEventBus | null;
  dispose(): void;
};

/** What the shared set may be given (`Creatures.tsx`); each has a fallback. */
export type PishachBodyDeps = {
  /** The weather's wetness (`weather.uniforms.wetness`); the tuning's constant without it. */
  readonly wetness?: Node<'float'>;
  /** The game's bus: the bodies' screech, snarls and blows (`sound:requested`); silent without. */
  readonly events?: GameEventBus;
};

export function createPishachBodyShared(deps: PishachBodyDeps = {}): PishachBodyShared {
  const { geometry, bind } = createPishachGeometry(T);
  const material = createPishachMaterial(T.look, deps.wetness ?? float(T.look.defaultWetness));
  return {
    geometry,
    material,
    bind,
    events: deps.events ?? null,
    dispose: () => {
      material.dispose();
      geometry.dispose();
    },
  };
}

/** Animators of the mounted bodies by id (debug: `__DS__.pishachBodies()`, while any is mounted). */
const animators = new Map<string, PishachAnimator>();
const listBodies = () => [...animators.entries()].map(([id, a]) => ({ id, ...a.stats() }));
let unexpose: (() => void) | null = null;

/**
 * The Pishach's body (P14.4, GDD §8.2): a gaunt, ash-grey thing crouched low, built in code
 * (`body-geometry.ts`: one skinned mesh over a procedural skeleton; this body owns only its bones
 * and skeleton) and posed every frame by its animator (`body-animator.ts`: the crouched lope, the
 * all-fours run, the screech, the lunge, the freeze) in `ai.body.anim:<id>` (update, order 40).
 * One draw in the main pass; it casts for the torch, the lamps and the sun's near cascades
 * (`RENDER_LAYERS.detail`). Never disposes `shared`.
 */
export function PishachBody(props: PishachBodyProps): ReactElement | null {
  const { pose, debugId, shared } = props;
  const scheduler = useScheduler();
  const fallbackId = useId();
  const id = debugId ?? fallbackId;
  const [group, setGroup] = useState<Group | null>(null);
  const live = useRef(pose);
  live.current = pose;

  useEffect(() => {
    const g = new Group();
    g.name = `body:${id}`;
    const bones = createPishachBones(shared.bind);
    const mesh = new SkinnedMesh(shared.geometry, shared.material);
    mesh.name = 'pishach';
    mesh.add(bones[0] as Bone);
    mesh.updateMatrixWorld(true);
    const skeleton = new Skeleton(bones);
    mesh.bind(skeleton);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.layers.set(RENDER_LAYERS.detail);
    // Its poses reach far past the bind pose's bounds (crawling, lunging): a fixed sphere.
    mesh.boundingSphere = new Sphere(new Vector3(0, T.bounds.centerY, 0), T.bounds.radiusM);
    g.add(mesh);
    const animator = createPishachAnimator(g, bones, shared.bind, T, hashSeed('pishach-body', id));
    animators.set(id, animator);
    if (!unexpose) unexpose = exposeDebug('pishachBodies', listBodies);
    // Its voice (P14.4, s4): from its head, through the bus, when the session gave one.
    const events = shared.events;
    const voice = events
      ? createPishachVoice(
          PISHACH_SOUNDS,
          createRng('pishach-voice', hashSeed('pishach-voice', id)).next,
          T.freeze.fromWrongness,
        )
      : null;
    const emit: VoiceEmit = (asset, gain, falloff) => {
      const p = live.current;
      events?.emit('sound:requested', {
        asset,
        pos: { x: p.x, y: p.y + PISHACH_SOUNDS.mouthM, z: p.z },
        gain,
        falloff,
      });
    };
    const removers = [
      scheduler.register({
        id: `ai.body.anim:${id}`,
        phase: 'update',
        order: 40,
        enabled: true,
        update: (ctx, dtS) => {
          animator.update(live.current, dtS, ctx.elapsedS);
          voice?.update(live.current, ctx.elapsedS, emit);
        },
      }),
    ];
    if (events && voice) {
      // Its blow landed: the first wounds, a second kills (the runtime's `hitPlayer`).
      removers.push(
        events.on('player:wounded', (e) => {
          if (e.by === id) voice.hit(emit);
        }),
        events.on('creature:caught', (e) => {
          if (e.id === id) voice.hit(emit);
        }),
      );
    }
    setGroup(g);
    return () => {
      for (const remove of removers) remove();
      if (animators.get(id) === animator) animators.delete(id);
      if (animators.size === 0) {
        unexpose?.();
        unexpose = null;
      }
      // Only the body's own: the skeleton's bone matrices. `shared` stays built.
      skeleton.dispose();
      g.removeFromParent();
      setGroup(null);
    };
  }, [scheduler, id, shared]);

  return group ? <primitive object={group} dispose={null} /> : null;
}
