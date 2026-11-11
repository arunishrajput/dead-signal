import type { NavTuning } from '@content/tuning/nav';
import { useScheduler } from '@engine/core/scheduler-react';
import type { NavLineColors, Rgb } from '@engine/nav/debug-lines';
import { createLineBuffer, writeNavLines } from '@engine/nav/debug-lines';
import type { NavWaypoint } from '@engine/nav/nav-query';
import type { NavWorld } from '@engine/nav/nav-world';
import type { PlayerPose } from '@game/player/pose';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  LineBasicNodeMaterial,
  LineSegments,
} from 'three/webgpu';

/** The last path `__DS__.nav.path` found, drawn with the mesh; `version` bumps on each. */
export type NavDebugPath = { points: readonly NavWaypoint[] | null; version: number };

const rgb = (hex: string): Rgb => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

/** Redraw when the player has moved this share of the drawn radius. */
const MOVE_SHARE = 0.25;

/**
 * The navmesh's polygon edges round the player, its door links and the last debug path, as
 * lines (P13.1, `?debug`): mounted only while shown (`__DS__.nav.show(true)` or the Nav panel
 * folder), so it costs nothing off. Like `ColliderDebug`, the lines live in a reused, growable
 * buffer refreshed in `lateUpdate` at `debug.hz`, only when the mesh, the path or the player's
 * place changed. WebGPU-safe: a `LineSegments` with a `LineBasicNodeMaterial`.
 */
export function NavDebug(props: {
  readonly world: NavWorld;
  readonly pose: PlayerPose;
  readonly tuning: NavTuning['debug'];
  readonly path: NavDebugPath;
}): ReactElement {
  const { world, pose, tuning, path } = props;
  const scheduler = useScheduler();
  const [lines] = useState(() => {
    // A placeholder with an empty draw range (warm-up compiles hidden objects too).
    const placeholder = new BufferGeometry();
    placeholder.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    placeholder.setAttribute('color', new BufferAttribute(new Float32Array(6), 3));
    placeholder.setDrawRange(0, 0);
    const segments = new LineSegments(
      placeholder,
      new LineBasicNodeMaterial({ vertexColors: true }),
    );
    segments.name = 'nav-debug';
    segments.frustumCulled = false;
    return segments;
  });

  useEffect(
    () => () => {
      lines.geometry.dispose();
      lines.material.dispose();
    },
    [lines],
  );

  useEffect(() => {
    const colors: NavLineColors = {
      edge: rgb(tuning.edge),
      border: rgb(tuning.border),
      link: rgb(tuning.link),
      path: rgb(tuning.path),
    };
    const buffer = createLineBuffer();
    let generation = -1;
    let drawnVersion = -1;
    let drawnPath = -1;
    let drawnX = Number.POSITIVE_INFINITY;
    let drawnZ = Number.POSITIVE_INFINITY;
    return scheduler.register({
      id: 'debug.nav',
      phase: 'lateUpdate',
      tickHz: tuning.hz,
      enabled: true,
      update: () => {
        const moved = Math.hypot(pose.x - drawnX, pose.z - drawnZ) > tuning.radiusM * MOVE_SHARE;
        if (!moved && world.version === drawnVersion && path.version === drawnPath) return;
        drawnVersion = world.version;
        drawnPath = path.version;
        drawnX = pose.x;
        drawnZ = pose.z;
        const count = writeNavLines(
          buffer,
          world.mesh,
          pose.x,
          pose.z,
          tuning.radiusM,
          tuning.liftM,
          colors,
          path.points,
        );
        if (buffer.generation !== generation) {
          // The buffer grew: new GPU buffers need a new geometry; the old one's are released.
          generation = buffer.generation;
          lines.geometry.dispose();
          lines.geometry = new BufferGeometry();
          lines.geometry.setAttribute('position', new BufferAttribute(buffer.positions, 3));
          lines.geometry.setAttribute('color', new BufferAttribute(buffer.colors, 3));
        }
        const position = lines.geometry.getAttribute('position');
        const color = lines.geometry.getAttribute('color');
        if (position instanceof BufferAttribute) position.needsUpdate = true;
        if (color instanceof BufferAttribute) color.needsUpdate = true;
        lines.geometry.setDrawRange(0, count);
      },
    });
  }, [scheduler, lines, world, pose, tuning, path]);

  return <primitive object={lines} />;
}
