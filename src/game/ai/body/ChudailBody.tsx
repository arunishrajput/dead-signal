import { CHUDAIL_BODY_TUNING as T } from '@content/creatures/chudail-body';
import { useScheduler } from '@engine/core/scheduler-react';
import { hashSeed } from '@engine/procgen/rng';
import { RENDER_LAYERS } from '@engine/render/layers';
import { useModel } from '@game/assets/useAsset';
import type { ReactElement } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { float } from 'three/tsl';
import type { BufferGeometry, Node, SkinnedMesh } from 'three/webgpu';
import { BufferAttribute, Group, Sphere, Vector3 } from 'three/webgpu';
import type { BodyAnimator } from './body-animator';
import { createBodyAnimator } from './body-animator';
import type { BodyMaterials } from './body-materials';
import { createBodyMaterials } from './body-materials';
import type { CreatureBodyPose, GroundProbe } from './body-pose';
import { cloneSkinned } from './clone-skinned';
import { mergeSkinnedSiblings } from './merge-skinned';

/**
 * The build quantizes the scalar cloth share to a normalized 16-bit attribute, a vertex format
 * WebGPU doesn't have for one component (three r186: "Vertex format not supported yet"). Decoded
 * to float once on the shared (cached) geometry; later bodies find it done.
 */
function floatShare(geometry: BufferGeometry): void {
  const share = geometry.getAttribute('_share');
  if (!share || share.array instanceof Float32Array) return;
  const values = new Float32Array(share.count);
  for (let i = 0; i < share.count; i++) values[i] = share.getX(i);
  geometry.setAttribute('_share', new BufferAttribute(values, 1));
}

export type ChudailBodyProps = {
  /** Written by the creature runtime each frame (before this body's system runs). */
  readonly pose: CreatureBodyPose;
  readonly ground: GroundProbe;
  /** Names the body's system and seeds its wrong-motion layers. */
  readonly debugId?: string;
  /** The weather's wetness (`weather.uniforms.wetness`); the tuning's constant without it. */
  readonly wetness?: Node<'float'>;
  /** Where the animator is published (debug hooks, the showcase), if anywhere. */
  readonly port?: { current: BodyAnimator | null };
  /**
   * Materials shared by every body of a session (P14.2b): the body doesn't dispose them, so their
   * shader programs stay built for the next body (WebGL rebuilt them at each spawn otherwise).
   * Without them the body makes its own (`wetness`) and disposes them.
   */
  readonly materials?: BodyMaterials;
};

/**
 * The Chudail's body (P13.5, GDD §8.1): her skinned model (`mdl/chudail-01`, a ref held while
 * mounted) with TSL materials that wet in the rain, posed every frame by the body animator in a
 * scheduler system (`ai.body.anim:<id>`, update phase, order 40: after the creature runtime's
 * locomotion). One draw a pass (the body and the drape merged, P18.1); it casts shadows for the torch and
 * the lamps, and for the sun's near cascades on Medium and up (`RENDER_LAYERS.detail`). Renders
 * nothing until the model has loaded.
 */
export function ChudailBody(props: ChudailBodyProps): ReactElement | null {
  const { pose, ground, debugId, wetness, port, materials: shared } = props;
  const model = useModel(T.model.assetId);
  const scheduler = useScheduler();
  const fallbackId = useId();
  const id = debugId ?? fallbackId;
  const [group, setGroup] = useState<Group | null>(null);
  // The latest props without re-creating the body when a parent passes new closures.
  const live = useRef({ pose, ground });
  live.current.pose = pose;
  live.current.ground = ground;

  useEffect(() => {
    if (!model) return;
    const g = new Group();
    g.name = `body:${id}`;
    const instance = cloneSkinned(model.scene);
    g.add(instance);
    // Shared materials outlive the body (their programs stay built for the next one, P14.2b).
    const materials =
      shared ?? createBodyMaterials(T.material, wetness ?? float(T.material.defaultWetness));
    instance.traverse((o) => {
      const mesh = o as SkinnedMesh;
      if (mesh.isSkinnedMesh) floatShare(mesh.geometry);
    });
    // The body and the drape as one mesh: one draw a pass (P18.1).
    const meshes: SkinnedMesh[] = mergeSkinnedSiblings(instance);
    for (const mesh of meshes) {
      mesh.material = materials.body;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.layers.set(RENDER_LAYERS.detail);
      // Her poses reach past the bind pose's bounds (crawling, reaching): a fixed sphere.
      mesh.boundingSphere = new Sphere(new Vector3(0, T.bounds.centerY, 0), T.bounds.radiusM);
    }
    const animator = createBodyAnimator(g, T, hashSeed('chudail-body', id));
    if (port) port.current = animator;
    const remove = scheduler.register({
      id: `ai.body.anim:${id}`,
      phase: 'update',
      order: 40,
      enabled: true,
      update: (ctx, dtS) =>
        animator.update(live.current.pose, live.current.ground, dtS, ctx.elapsedS),
    });
    setGroup(g);
    return () => {
      remove();
      if (port && port.current === animator) port.current = null;
      for (const mesh of meshes) mesh.skeleton.dispose();
      if (!shared) materials.dispose();
      g.removeFromParent();
      setGroup(null);
    };
  }, [model, scheduler, id, wetness, port, shared]);

  return group ? <primitive object={group} dispose={null} /> : null;
}
