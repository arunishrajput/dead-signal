import { useScheduler } from '@engine/core/scheduler-react';
import { RENDER_LAYERS } from '@engine/render/layers';
import type { ReactElement } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { color } from 'three/tsl';
import {
  CapsuleGeometry,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
  SphereGeometry,
} from 'three/webgpu';
import type { CreatureBodyPose } from '../body/body-pose';

export type PishachBodyProps = {
  /** Written by the creature runtime each frame (before this body's system runs). */
  readonly pose: CreatureBodyPose;
  readonly debugId?: string;
  /** Shared by every Pishach body of a session (not disposed by the body: its programs stay). */
  readonly shared: PishachBodyShared;
};

/** The geometry and material every Pishach body draws with (one set per session). */
export type PishachBodyShared = {
  readonly material: MeshStandardNodeMaterial;
  readonly torso: CapsuleGeometry;
  readonly head: SphereGeometry;
  dispose(): void;
};

export function createPishachBodyShared(): PishachBodyShared {
  const material = new MeshStandardNodeMaterial();
  material.colorNode = color(0x1c1a17);
  material.roughness = 0.85;
  const torso = new CapsuleGeometry(0.22, 0.7, 4, 8);
  const head = new SphereGeometry(0.16, 10, 8);
  return {
    material,
    torso,
    head,
    dispose: () => {
      material.dispose();
      torso.dispose();
      head.dispose();
    },
  };
}

/**
 * The Pishach's body: P14.2b's stand-in (a hunched, ash-dark shape low to the ground, so a
 * spawned Pishach can be seen and tested) until P14.4 brings the real one. Placed from the pose
 * each frame in `ai.body.anim:<id>` (update, order 40). Two draws, casting on the `detail` layer.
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
    const torso = new Mesh(shared.torso, shared.material);
    // Hunched: the torso tipped forward, low to the ground.
    torso.rotation.x = -1.1;
    torso.position.set(0, 0.55, 0.1);
    const head = new Mesh(shared.head, shared.material);
    head.position.set(0, 0.72, -0.42);
    for (const mesh of [torso, head]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.layers.set(RENDER_LAYERS.detail);
      g.add(mesh);
    }
    const remove = scheduler.register({
      id: `ai.body.anim:${id}`,
      phase: 'update',
      order: 40,
      enabled: true,
      update: () => {
        const p = live.current;
        g.visible = p.visible;
        g.position.set(p.x, p.y, p.z);
        g.rotation.y = p.yawRad;
      },
    });
    setGroup(g);
    return () => {
      remove();
      g.removeFromParent();
      setGroup(null);
    };
  }, [scheduler, id, shared]);

  return group ? <primitive object={group} dispose={null} /> : null;
}
