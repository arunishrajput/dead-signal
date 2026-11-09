import type { RainSim } from './rain';
import { RAIN_TUNING, TRAIL } from './rain';

/** A drop on the glass, pre-drawn once and stamped per drop (`drawImage` is the cheap path). */
export type DropSprites = {
  /** Lit by the night sky: dark above, a pale crescent below, a glint. */
  readonly cool: HTMLCanvasElement;
  /** The same drop holding the streetlight, added near it. */
  readonly warm: HTMLCanvasElement;
};

/** Where the streetlight is on the glass (CSS px), for the drops and streaks it lights. */
export type Light = { x: number; y: number; r: number };

const SPRITE_PX = 32;

function drop(doc: Document, crescent: string, glint: string, body: boolean): HTMLCanvasElement {
  const canvas = doc.createElement('canvas');
  canvas.width = SPRITE_PX;
  canvas.height = SPRITE_PX;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const c = SPRITE_PX / 2;
  const r = c - 2;
  if (body) {
    // A drop is a lens: it shows the scene upside down, the dark ground above, the sky below.
    const fill = g.createLinearGradient(0, c - r, 0, c + r);
    fill.addColorStop(0, 'rgba(6, 8, 10, 0.6)');
    fill.addColorStop(0.55, 'rgba(48, 52, 56, 0.32)');
    fill.addColorStop(1, 'rgba(150, 148, 140, 0.42)');
    g.fillStyle = fill;
    g.beginPath();
    g.arc(c, c, r, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = 'rgba(0, 0, 0, 0.42)';
    g.beginPath();
    g.arc(c, c, r - 0.8, Math.PI * 1.08, Math.PI * 1.92);
    g.stroke();
  }
  g.lineWidth = 2;
  g.strokeStyle = crescent;
  g.beginPath();
  g.arc(c, c, r - 1.5, Math.PI * 0.18, Math.PI * 0.82);
  g.stroke();
  g.fillStyle = glint;
  g.beginPath();
  g.arc(c - r * 0.36, c - r * 0.4, r * 0.17, 0, Math.PI * 2);
  g.fill();
  return canvas;
}

export function makeDropSprites(doc: Document): DropSprites {
  return {
    cool: drop(doc, 'rgba(226, 222, 210, 0.5)', 'rgba(255, 255, 255, 0.7)', true),
    warm: drop(doc, 'rgba(255, 186, 110, 0.85)', 'rgba(255, 220, 170, 0.9)', false),
  };
}

const STREAK = 'rgba(168, 180, 190, 0.13)';
const STREAK_LIT = 'rgba(255, 184, 108, 0.34)';
const TRAIL_STYLE = 'rgba(150, 160, 166, 0.1)';

/**
 * One frame of rain: the streaks outside (brighter where the lamp lights them), the runners'
 * wet trails, then every drop on the glass. Allocates nothing.
 */
export function drawRain(
  ctx: CanvasRenderingContext2D,
  sim: RainSim,
  sprites: DropSprites,
  light: Light,
): void {
  ctx.clearRect(0, 0, sim.width, sim.height);
  const { streak, bead, runner } = sim;
  const slant = RAIN_TUNING.streak.slant;
  const r2 = light.r * light.r;

  ctx.lineCap = 'round';
  ctx.lineWidth = 1;
  ctx.strokeStyle = STREAK;
  ctx.beginPath();
  for (let k = 0; k < streak.x.length; k++) {
    const x = streak.x[k] ?? 0;
    const y = streak.y[k] ?? 0;
    const len = streak.len[k] ?? 0;
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * slant, y - len);
  }
  ctx.stroke();
  ctx.strokeStyle = STREAK_LIT;
  ctx.beginPath();
  for (let k = 0; k < streak.x.length; k++) {
    const x = streak.x[k] ?? 0;
    const y = streak.y[k] ?? 0;
    const dx = x - light.x;
    const dy = y - light.y;
    if (dx * dx + dy * dy > r2) continue;
    const len = streak.len[k] ?? 0;
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * slant, y - len);
  }
  ctx.stroke();

  ctx.strokeStyle = TRAIL_STYLE;
  for (let j = 0; j < runner.x.length; j++) {
    const count = runner.trailCount[j] ?? 0;
    if ((runner.wait[j] ?? 1) > 0 || count < 2) continue;
    const head = runner.trailHead[j] ?? 0;
    ctx.lineWidth = (runner.r[j] ?? 2) * 0.8;
    ctx.beginPath();
    for (let n = 0; n < count; n++) {
      // Oldest first: the ring's head is the next slot, so the oldest kept point follows it.
      const slot = j * TRAIL + ((head - count + n + TRAIL) % TRAIL);
      const x = runner.trailX[slot] ?? 0;
      const y = runner.trailY[slot] ?? 0;
      if (n === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(runner.x[j] ?? 0, runner.y[j] ?? 0);
    ctx.stroke();
  }

  for (let i = 0; i < bead.x.length; i++) {
    if ((bead.wait[i] ?? 1) > 0) continue;
    stamp(ctx, sprites, light, bead.x[i] ?? 0, bead.y[i] ?? 0, bead.r[i] ?? 1, 1);
  }
  for (let j = 0; j < runner.x.length; j++) {
    if ((runner.wait[j] ?? 1) > 0) continue;
    // A sliding drop is pulled a little long.
    const stretch = 1 + Math.min(0.35, (runner.vy[j] ?? 0) / 900);
    stamp(ctx, sprites, light, runner.x[j] ?? 0, runner.y[j] ?? 0, runner.r[j] ?? 2, stretch);
  }
  ctx.globalAlpha = 1;
}

function stamp(
  ctx: CanvasRenderingContext2D,
  sprites: DropSprites,
  light: Light,
  x: number,
  y: number,
  r: number,
  stretch: number,
): void {
  const d = r * 2;
  const h = d * stretch;
  ctx.globalAlpha = 1;
  ctx.drawImage(sprites.cool, x - r, y - h * 0.5, d, h);
  const dx = x - light.x;
  const dy = y - light.y;
  const near = 1 - Math.sqrt(dx * dx + dy * dy) / light.r;
  if (near > 0) {
    ctx.globalAlpha = near;
    ctx.drawImage(sprites.warm, x - r, y - h * 0.5, d, h);
  }
}
