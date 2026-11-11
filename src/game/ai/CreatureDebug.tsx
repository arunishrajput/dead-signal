import type { ChudailTuning } from '@content/creatures/chudail';
import type { CreaturesTuning } from '@content/tuning/creatures';
import { sightRangeM } from '@engine/ai/perception';
import { useScheduler } from '@engine/core/scheduler-react';
import type { LineBuffer } from '@engine/nav/debug-lines';
import { createLineBuffer } from '@engine/nav/debug-lines';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import { BufferAttribute, BufferGeometry, LineBasicNodeMaterial, LineSegments } from 'three/webgpu';
import type { CreatureSim } from './creature';
import type { CreatureRuntime } from './creature-runtime';

type Rgb = readonly [number, number, number];

/** Colours by awareness level (calm, suspicious, alerted), the path, the sight line, memory. */
const LEVEL: readonly Rgb[] = [
  [0.55, 0.6, 0.65],
  [1, 0.72, 0.2],
  [1, 0.2, 0.15],
];
const PATH: Rgb = [0.35, 0.8, 1];
const SEES: Rgb = [0.3, 1, 0.4];
const MEMORY: Rgb = [0.9, 0.4, 1];
/** Segments in the cone's far arc. */
const ARC = 10;
/** Lines drawn this far above the ground, m. */
const LIFT_M = 0.08;
const GROWTH = 1.5;

function vertex(b: LineBuffer, x: number, y: number, z: number, c: Rgb): void {
  if ((b.count + 1) * 3 > b.positions.length) {
    const size = Math.ceil((b.count + 1) * GROWTH) * 3;
    const positions = new Float32Array(size);
    const colors = new Float32Array(size);
    positions.set(b.positions);
    colors.set(b.colors);
    b.positions = positions;
    b.colors = colors;
    b.generation++;
  }
  const i = b.count * 3;
  b.positions[i] = x;
  b.positions[i + 1] = y;
  b.positions[i + 2] = z;
  b.colors[i] = c[0];
  b.colors[i + 1] = c[1];
  b.colors[i + 2] = c[2];
  b.count++;
}

function segment(
  b: LineBuffer,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  c: Rgb,
): void {
  vertex(b, ax, ay, az, c);
  vertex(b, bx, by, bz, c);
}

/** One creature's path, sight cone (at the range she'd see the player now), sight line, memory. */
function writeCreature(
  b: LineBuffer,
  sim: CreatureSim,
  runtime: CreatureRuntime,
  chudail: ChudailTuning,
): void {
  const m = sim.mover;
  // The path from where she stands through the corners still ahead.
  let px = m.x;
  let py = m.y + LIFT_M;
  let pz = m.z;
  for (let i = m.pathIndex; i < m.pathCount; i++) {
    const x = m.path[i * 3] as number;
    const y = (m.path[i * 3 + 1] as number) + LIFT_M;
    const z = m.path[i * 3 + 2] as number;
    segment(b, px, py, pz, x, y, z, PATH);
    px = x;
    py = y;
    pz = z;
  }
  // The cone at eye height.
  const p = runtime.player;
  const eyeY = m.y + (sim.gait === 'crawl' ? chudail.crawlEyeM : chudail.eyeM);
  const range = sightRangeM(chudail.sight, { light01: p.light01, crouched: p.crouched });
  const half = (chudail.sight.coneDeg * Math.PI) / 360;
  const color = LEVEL[sim.memory.level] ?? LEVEL[0] ?? PATH;
  let lastX = 0;
  let lastZ = 0;
  for (let i = 0; i <= ARC; i++) {
    const a = m.yawRad - half + (2 * half * i) / ARC;
    const x = m.x - Math.sin(a) * range;
    const z = m.z - Math.cos(a) * range;
    if (i === 0 || i === ARC) segment(b, m.x, eyeY, m.z, x, eyeY, z, color);
    if (i > 0) segment(b, lastX, eyeY, lastZ, x, eyeY, z, color);
    lastX = x;
    lastZ = z;
  }
  // A line to the player's eye while she sees them; a cross where she thinks they are.
  if (sim.seesPlayer) segment(b, m.x, eyeY, m.z, p.x, p.y + p.eyeM, p.z, SEES);
  const lk = sim.memory.lastKnown;
  if (lk) {
    const y = lk.y + LIFT_M;
    segment(b, lk.x - 0.4, y, lk.z - 0.4, lk.x + 0.4, y, lk.z + 0.4, MEMORY);
    segment(b, lk.x - 0.4, y, lk.z + 0.4, lk.x + 0.4, y, lk.z - 0.4, MEMORY);
  }
}

/** "chudail-1 hunt/chase ▮▮▮▮▯▯▯▯ 0.52 L1 sees 14 m": a creature's line in the `?debug` overlay. */
export function creatureLine(sim: CreatureSim, runtime: CreatureRuntime): string {
  const a = sim.memory.awareness;
  const filled = Math.round(a * 8);
  const bar = '▮'.repeat(filled) + '▯'.repeat(8 - filled);
  const p = runtime.player;
  const d = Math.hypot(sim.mover.x - p.x, sim.mover.z - p.z);
  const id = sim.id.replace('creature:', '');
  const sees = sim.seesPlayer ? ' sees' : '';
  return `${id} ${sim.label} ${bar} ${a.toFixed(2)} L${sim.memory.level}${sees} ${d.toFixed(0)} m ${sim.lod}`;
}

/**
 * The creatures as the AI sees them (P13.9, `?debug`): each near creature's path, sight cone
 * (coloured by awareness level, drawn at the range she would see the player now), the line to the
 * player while she sees them and a cross at her last known place. Mounted only while shown
 * (`__DS__.creatures.show(true)`, the AI panel folder); a reused growable line buffer refreshed at
 * `debugHz` in `lateUpdate`; one draw call. The state labels and awareness bars are overlay lines.
 */
export function CreatureDebug(props: {
  readonly runtime: CreatureRuntime;
  readonly tuning: CreaturesTuning;
  readonly chudail: ChudailTuning;
}): ReactElement {
  const { runtime, tuning, chudail } = props;
  const scheduler = useScheduler();
  const [lines] = useState(() => {
    const placeholder = new BufferGeometry();
    placeholder.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    placeholder.setAttribute('color', new BufferAttribute(new Float32Array(6), 3));
    placeholder.setDrawRange(0, 0);
    const segments = new LineSegments(
      placeholder,
      new LineBasicNodeMaterial({ vertexColors: true }),
    );
    segments.name = 'ai-debug';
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
    const buffer = createLineBuffer(512);
    let generation = -1;
    return scheduler.register({
      id: 'debug.ai',
      phase: 'lateUpdate',
      tickHz: tuning.debugHz,
      enabled: true,
      update: () => {
        buffer.count = 0;
        for (const sim of runtime.list()) {
          if (sim.lod === 'near') writeCreature(buffer, sim, runtime, chudail);
        }
        if (buffer.generation !== generation) {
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
        lines.geometry.setDrawRange(0, buffer.count);
      },
    });
  }, [scheduler, lines, runtime, tuning, chudail]);
  return <primitive object={lines} />;
}
