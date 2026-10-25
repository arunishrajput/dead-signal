import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import { useRapier } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useEffect, useRef, useState } from 'react';
import { BufferAttribute, BufferGeometry, LineBasicNodeMaterial, LineSegments } from 'three/webgpu';

/** The wireframe refreshes at this rate: plenty for static levels, and cheap. */
const REFRESH_HZ = 20;
/** Buffers grow by this factor when the world outgrows them, so they rarely reallocate. */
const GROWTH = 1.5;

/**
 * Rapier's collider wireframes (`?debug`; off until toggled in the Physics panel folder or with
 * `__DS__.colliders(true)`). Unlike `<Physics debug>`, which builds a new geometry every frame, this
 * copies `world.debugRender()` into reused buffers, in the `lateUpdate` phase so it also refreshes
 * while paused. Mount inside `<Physics>`.
 */
export function ColliderDebug(): ReactElement {
  const scheduler = useScheduler();
  const { world } = useRapier();
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const [lines] = useState(() => {
    // A placeholder segment with an empty draw range: shader warm-up compiles hidden objects too,
    // and WebGL warns about a geometry without a position attribute (seen in P3.5b).
    const placeholder = new BufferGeometry();
    placeholder.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    placeholder.setAttribute('color', new BufferAttribute(new Float32Array(8), 4));
    placeholder.setDrawRange(0, 0);
    const segments = new LineSegments(
      placeholder,
      new LineBasicNodeMaterial({ vertexColors: true }),
    );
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
    const removers = [
      registerDebugFolder('Physics', {
        colliders: { kind: 'toggle', get: () => visibleRef.current, set: setVisible },
      }),
      exposeDebug('colliders', (on?: boolean) => {
        if (on !== undefined) setVisible(on);
        return on ?? visibleRef.current;
      }),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, []);

  useEffect(() => {
    lines.visible = visible;
    if (!visible) return;
    let capacity = 0;
    return scheduler.register({
      id: 'debug.colliders',
      phase: 'lateUpdate',
      tickHz: REFRESH_HZ,
      enabled: true,
      update: () => {
        const { vertices, colors } = world.debugRender();
        const count = vertices.length / 3;
        if (count > capacity) {
          capacity = Math.ceil(count * GROWTH);
          // New GPU buffers need a new geometry; the old one's are released.
          lines.geometry.dispose();
          lines.geometry = new BufferGeometry();
          lines.geometry.setAttribute(
            'position',
            new BufferAttribute(new Float32Array(capacity * 3), 3),
          );
          lines.geometry.setAttribute(
            'color',
            new BufferAttribute(new Float32Array(capacity * 4), 4),
          );
        }
        const position = lines.geometry.getAttribute('position');
        const color = lines.geometry.getAttribute('color');
        if (!(position instanceof BufferAttribute) || !(color instanceof BufferAttribute)) return;
        position.array.set(vertices);
        color.array.set(colors);
        position.needsUpdate = true;
        color.needsUpdate = true;
        lines.geometry.setDrawRange(0, count);
      },
    });
  }, [visible, lines, scheduler, world]);

  return <primitive object={lines} />;
}
