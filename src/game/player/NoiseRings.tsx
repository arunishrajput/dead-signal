import { useScheduler } from '@engine/core/scheduler-react';
import type { GameEventBus } from '@game/events';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import { Mesh, MeshBasicNodeMaterial, RingGeometry, Vector3 } from 'three/webgpu';
import type { PlayerSim } from './player-sim';

// Debug visuals (`?debug`), so the look lives here rather than in content.
const SEGMENTS = 96;
/** Ring width as a share of its radius (the unit ring is scaled to the noise radius). */
const INNER = 0.97;
const LIFT_M = 0.05;
const PULSE_FADE_S = 0.6;
const STEADY_COLOR = 0x4fc3f7;
const PULSE_COLOR = 0xffb74d;

type NoiseRingsProps = { readonly sim: PlayerSim; readonly events: GameEventBus };

/**
 * `?debug`: the player's noise on the ground. A steady ring at the current radius
 * (`sim.noiseRadiusM`) and a pulse ring that flashes at each `noise:emitted` the player makes,
 * landings included. Drawn without depth testing, so the radius shows through walls.
 */
export function NoiseRings({ sim, events }: NoiseRingsProps): ReactElement {
  const scheduler = useScheduler();
  const [parts] = useState(() => {
    const geometry = new RingGeometry(INNER, 1, SEGMENTS);
    geometry.rotateX(-Math.PI / 2);
    const material = (color: number): MeshBasicNodeMaterial =>
      new MeshBasicNodeMaterial({ color, transparent: true, depthTest: false, depthWrite: false });
    const steady = new Mesh(geometry, material(STEADY_COLOR));
    const pulse = new Mesh(geometry, material(PULSE_COLOR));
    for (const ring of [steady, pulse]) {
      ring.frustumCulled = false;
      ring.renderOrder = 10;
      ring.visible = false;
    }
    return { geometry, steady, pulse };
  });

  useEffect(
    () => () => {
      parts.geometry.dispose();
      parts.steady.material.dispose();
      parts.pulse.material.dispose();
    },
    [parts],
  );

  useEffect(() => {
    const at = new Vector3();
    let pulseRadius = 0;
    let pulseAgeS = PULSE_FADE_S;
    const off = events.on('noise:emitted', (noise) => {
      if (noise.source !== 'player') return;
      pulseRadius = noise.radius;
      pulseAgeS = 0;
    });
    const unregister = scheduler.register({
      id: 'debug.noiseRings',
      phase: 'lateUpdate',
      enabled: true,
      update: (ctx, dtS) => {
        at.lerpVectors(sim.prevFeet, sim.feet, ctx.alpha);
        at.y += LIFT_M;
        const { steady, pulse } = parts;
        steady.visible = sim.noiseRadiusM > 0;
        steady.position.copy(at);
        steady.scale.setScalar(Math.max(sim.noiseRadiusM, 1e-3));
        pulseAgeS += dtS;
        const life = pulseAgeS / PULSE_FADE_S;
        pulse.visible = life < 1;
        pulse.position.copy(at);
        pulse.scale.setScalar(Math.max(pulseRadius * (0.9 + 0.1 * life), 1e-3));
        pulse.material.opacity = 1 - life;
      },
    });
    return () => {
      off();
      unregister();
    };
  }, [scheduler, events, sim, parts]);

  return (
    <>
      <primitive object={parts.steady} />
      <primitive object={parts.pulse} />
    </>
  );
}
