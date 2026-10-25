import type { FoliageAtlasTuning } from '@content/tuning/trees';
import type { Rng } from '@engine/procgen';
import { createRng } from '@engine/procgen';
import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
} from 'three/webgpu';

/**
 * The foliage atlas (P5.3): one cell per kind of card, drawn on a canvas at load (deterministic:
 * a seeded RNG), cells side by side along u: 0 a deodar spray (a twig with tufts of short
 * needles), 1 a chir pine tuft (long needles bursting from a twig's end), 2 a banj oak cluster
 * (lance-shaped leaves round a twig). Red is shading (0 deep inside … 1 the lit outer needles),
 * alpha is coverage; materials tint red between a species' dark and light colours. A card's v
 * runs from its base (0) to its tip (1): the canvas's top row is the tip.
 */
export function createFoliageAtlas(
  tuning: FoliageAtlasTuning,
  cells = 3,
): CanvasTexture<OffscreenCanvas> {
  const size = tuning.cellPx;
  const canvas = new OffscreenCanvas(size * cells, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('[foliage] no 2D canvas context');
  ctx.clearRect(0, 0, size * cells, size);
  ctx.lineCap = 'round';
  const rng = createRng('foliage-atlas');
  drawDeodarSpray(ctx, 0, size, rng.fork('deodar'));
  drawPineTuft(ctx, size, size, rng.fork('pine'));
  drawOakCluster(ctx, size * 2, size, rng.fork('oak'));
  const texture = new CanvasTexture(canvas);
  texture.name = 'foliage atlas';
  // Shading and coverage, not colour: no sRGB decode.
  texture.colorSpace = NoColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 2;
  return texture;
}

type Ctx = OffscreenCanvasRenderingContext2D;

/** A grey of brightness `b` (0–1) in the red channel (and the rest, for previews). */
const shade = (b: number, alpha = 1): string => {
  const v = Math.round(Math.min(1, Math.max(0, b)) * 255);
  return `rgba(${v},${v},${v},${alpha})`;
};

function stroke(ctx: Ctx, points: readonly [number, number][], width: number, b: number): void {
  const [first, ...rest] = points;
  if (!first) return;
  ctx.strokeStyle = shade(b);
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(first[0], first[1]);
  for (const [x, y] of rest) ctx.lineTo(x, y);
  ctx.stroke();
}

/** Deodar: a gently curved twig, side twigs, and tufts of short needles along them. */
function drawDeodarSpray(ctx: Ctx, x0: number, size: number, rng: Rng): void {
  const cx = x0 + size / 2;
  const twig = (sx: number, sy: number, angle: number, length: number, depth: number): void => {
    const pts: [number, number][] = [];
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const bend = Math.sin(f * Math.PI) * 0.15;
      pts.push([
        sx + Math.sin(angle + bend) * length * f,
        sy - Math.cos(angle + bend) * length * f,
      ]);
    }
    stroke(ctx, pts, depth === 0 ? 4 : 2.5, 0.15);
    // Needle tufts along the twig (spur shoots: a burst of 10–16 needles).
    const tufts = depth === 0 ? 22 : 9;
    for (let t = 0; t < tufts; t++) {
      const f = 0.08 + (0.92 * (t + rng.next() * 0.6)) / tufts;
      const [tx, ty] = pts[Math.min(steps, Math.round(f * steps))] ?? [sx, sy];
      const ox = tx + (rng.next() - 0.5) * 18;
      const oy = ty + (rng.next() - 0.5) * 18;
      // Narrower towards the tip of the spray.
      const reach = (16 + rng.next() * 10) * (1 - 0.45 * f) * (depth === 0 ? 1 : 0.85);
      const needles = 10 + rng.int(0, 7);
      const brightness = 0.45 + rng.next() * 0.55;
      for (let k = 0; k < needles; k++) {
        const a = rng.next() * Math.PI * 2;
        const l = reach * (0.6 + rng.next() * 0.4);
        stroke(
          ctx,
          [
            [ox, oy],
            [ox + Math.cos(a) * l, oy + Math.sin(a) * l * 0.85],
          ],
          2,
          brightness * (0.8 + rng.next() * 0.2),
        );
      }
    }
    if (depth === 0) {
      // Side twigs, alternating, swept towards the tip.
      const sides = 7;
      for (let s = 0; s < sides; s++) {
        const f = 0.12 + (0.75 * s) / sides;
        const [bx, by] = pts[Math.min(steps, Math.round(f * steps))] ?? [sx, sy];
        const dir = s % 2 === 0 ? 1 : -1;
        twig(bx, by, angle + dir * (0.75 + rng.next() * 0.3), length * (0.42 - 0.3 * f), 1);
      }
    }
  };
  twig(cx, size - 8, (rng.next() - 0.5) * 0.15, size * 0.9, 0);
}

/** Chir pine: a twig ending in a brush of long, fine needles bursting outwards and up. */
function drawPineTuft(ctx: Ctx, x0: number, size: number, rng: Rng): void {
  const cx = x0 + size / 2;
  const baseY = size - 8;
  const top = size * 0.42;
  stroke(
    ctx,
    [
      [cx, baseY],
      [cx + (rng.next() - 0.5) * 10, top],
    ],
    6,
    0.2,
  );
  // Fascicles of three, from the upper part of the twig, fanning up and out.
  const fascicles = 150;
  for (let i = 0; i < fascicles; i++) {
    const f = rng.next();
    const sy = top + (baseY - top) * f * 0.55;
    const sx = cx + (rng.next() - 0.5) * 6;
    const spread = (0.25 + 0.75 * f) * 1.35;
    const a = -Math.PI / 2 + (rng.next() - 0.5) * 2 * spread;
    const length = size * (0.32 + rng.next() * 0.2) * (1 - 0.3 * f);
    const brightness = 0.4 + rng.next() * 0.6;
    for (let k = 0; k < 3; k++) {
      const ak = a + (k - 1) * 0.04;
      const sag = (rng.next() - 0.3) * 0.25;
      const mid: [number, number] = [
        sx + Math.cos(ak) * length * 0.5,
        sy + Math.sin(ak) * length * 0.5,
      ];
      stroke(
        ctx,
        [[sx, sy], mid, [sx + Math.cos(ak + sag) * length, sy + Math.sin(ak + sag) * length]],
        2,
        brightness,
      );
    }
  }
}

/** Banj oak: lance-shaped leaves, darker inside, round a branching twig. */
function drawOakCluster(ctx: Ctx, x0: number, size: number, rng: Rng): void {
  const cx = x0 + size / 2;
  const baseY = size - 6;
  stroke(
    ctx,
    [
      [cx, baseY],
      [cx + 6, size * 0.55],
      [cx - 4, size * 0.2],
    ],
    6,
    0.15,
  );
  const leaves = 46;
  for (let i = 0; i < leaves; i++) {
    // Leaves fill a rounded cluster above the base.
    const a = rng.next() * Math.PI * 2;
    const r = Math.sqrt(rng.next()) * size * 0.36;
    const lx = cx + Math.cos(a) * r;
    const ly = size * 0.48 + Math.sin(a) * r * 1.05;
    const angle = Math.atan2(ly - baseY, lx - cx) + (rng.next() - 0.5) * 1.2;
    const length = size * (0.12 + rng.next() * 0.07);
    const width = length * (0.24 + rng.next() * 0.08);
    const inner = 1 - r / (size * 0.36);
    const brightness = 0.35 + (1 - inner) * 0.45 + rng.next() * 0.2;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle);
    ctx.fillStyle = shade(brightness);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(length * 0.45, -width, length, 0);
    ctx.quadraticCurveTo(length * 0.45, width, 0, 0);
    ctx.fill();
    // The midrib, a touch darker.
    ctx.strokeStyle = shade(brightness * 0.7);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(length * 0.9, 0);
    ctx.stroke();
    ctx.restore();
  }
}
