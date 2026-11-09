/**
 * What the title's window shows (P12.5), drawn once per size on Canvas 2D: the monsoon night
 * beyond the glass (the far ridge with the relay mast on it, deodars on the near slope, one
 * sodium streetlight blurred by the water) and the condensation on the inside of the panes, with
 * the game's name wiped into the fanlight by a finger. Places are fractions of the glass, so the
 * DOM (the frame's bars, the mast's red light) lines up with the canvas at any size.
 */

export const NIGHT = {
  /** The transom: the fanlight above it, the two casements below (fraction of the height). */
  transomY: 0.27,
  /** The casements' meeting stile (fraction of the width). */
  mullionX: 0.5,
  /** The streetlight's lamp, down the road in the left casement. */
  lamp: { x: 0.19, y: 0.5, glowR: 0.34 },
  /** The relay mast on the far ridge (GDD §13: its red light is the recurring "eye"). */
  mast: { x: 0.81, heightFrac: 0.15, baseFrac: 0.022 },
} as const;

/** The far ridge's height at `x` (fractions of the glass): a few long, slow hills. */
export function ridgeY(x: number): number {
  return (
    0.5 +
    0.04 * Math.sin(x * 5.3 + 0.6) +
    0.018 * Math.sin(x * 12.1 + 2.3) +
    0.007 * Math.sin(x * 31 + 1.1)
  );
}

/** The mast's tip (fractions of the glass), where its red light is. */
export function mastTip(): { readonly x: number; readonly y: number } {
  return { x: NIGHT.mast.x, y: ridgeY(NIGHT.mast.x) - NIGHT.mast.heightFrac };
}

/** The near slope below the ridge, where the deodars stand. */
function slopeY(x: number): number {
  return 0.69 + 0.03 * Math.sin(x * 4.1 + 2.2) + 0.012 * Math.sin(x * 15.7);
}

/** A cheap repeatable hash in [0, 1) for placing trees. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The night beyond the glass, `w` × `h` CSS px. Static: drawn on resize only. */
export function drawNight(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.clearRect(0, 0, w, h);

  // Cloud low over the valley, faintly lit from beneath by the one light left on.
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#06080b');
  sky.addColorStop(0.42, '#0d1116');
  sky.addColorStop(0.58, '#16171a');
  sky.addColorStop(1, '#07080a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const lampX = NIGHT.lamp.x * w;
  const lampY = NIGHT.lamp.y * h;
  const cloudGlow = ctx.createRadialGradient(lampX, lampY, 0, lampX, lampY, h * 0.9);
  cloudGlow.addColorStop(0, 'rgba(120, 70, 30, 0.15)');
  cloudGlow.addColorStop(1, 'rgba(120, 70, 30, 0)');
  ctx.fillStyle = cloudGlow;
  ctx.fillRect(0, 0, w, h);

  // Water on the glass softens everything beyond it.
  ctx.filter = 'blur(1.5px)';

  // The far ridge and the mast.
  ctx.fillStyle = '#05070a';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w + 8; x += 8) ctx.lineTo(x, ridgeY(x / w) * h);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  const tip = mastTip();
  const tx = tip.x * w;
  const ty = tip.y * h;
  const base = ridgeY(NIGHT.mast.x) * h + 2;
  const half = NIGHT.mast.baseFrac * w * 0.5;
  ctx.strokeStyle = '#05070a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(tx - half, base);
  ctx.lineTo(tx, ty);
  ctx.lineTo(tx + half, base);
  // Lattice bracing, tighter toward the top.
  for (let i = 1; i < 9; i++) {
    const t = i / 9;
    const y = base + (ty - base) * t;
    const span = half * (1 - t);
    ctx.moveTo(tx - span, y);
    ctx.lineTo(tx + span * 0.9, y - (base - ty) / 18);
  }
  ctx.stroke();

  // The near slope, its deodars in silhouette.
  ctx.fillStyle = '#030405';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w + 6; x += 6) ctx.lineTo(x, slopeY(x / w) * h);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  const trees = Math.round(w / 26);
  for (let i = 0; i < trees; i++) {
    const fx = (i + hash(i) * 0.8) / trees;
    const tall = (0.05 + hash(i + 50) * 0.07) * h;
    const wide = tall * (0.28 + hash(i + 90) * 0.12);
    const x = fx * w;
    const y = slopeY(fx) * h + 3;
    ctx.beginPath();
    ctx.moveTo(x, y - tall);
    ctx.lineTo(x + wide, y);
    ctx.lineTo(x - wide, y);
    ctx.closePath();
    ctx.fill();
  }

  // The streetlight: its pole runs down past the sill, its arm reaches over the road.
  ctx.strokeStyle = '#040404';
  ctx.lineWidth = Math.max(2, w * 0.0024);
  ctx.beginPath();
  ctx.moveTo(lampX + w * 0.03, h);
  ctx.lineTo(lampX + w * 0.03, lampY - h * 0.01);
  ctx.lineTo(lampX + w * 0.004, lampY);
  ctx.stroke();
  ctx.filter = 'none';

  // Sodium light, smeared by the water into a wide halo, and its run down the wet road.
  const glow = ctx.createRadialGradient(lampX, lampY, 0, lampX, lampY, NIGHT.lamp.glowR * h);
  glow.addColorStop(0, 'rgba(255, 176, 92, 0.55)');
  glow.addColorStop(0.12, 'rgba(236, 140, 56, 0.3)');
  glow.addColorStop(0.45, 'rgba(200, 110, 40, 0.1)');
  glow.addColorStop(1, 'rgba(200, 110, 40, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  const core = ctx.createRadialGradient(lampX, lampY, 0, lampX, lampY, h * 0.022);
  core.addColorStop(0, 'rgba(255, 236, 196, 1)');
  core.addColorStop(0.5, 'rgba(255, 190, 110, 0.75)');
  core.addColorStop(1, 'rgba(255, 170, 90, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(lampX - h * 0.03, lampY - h * 0.03, h * 0.06, h * 0.06);
  ctx.save();
  ctx.translate(lampX, h * 0.9);
  ctx.scale(1, 5);
  const road = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.045);
  road.addColorStop(0, 'rgba(255, 170, 90, 0.2)');
  road.addColorStop(1, 'rgba(255, 170, 90, 0)');
  ctx.fillStyle = road;
  ctx.fillRect(-h * 0.05, -h * 0.05, h * 0.1, h * 0.1);
  ctx.restore();

  ctx.restore();
}

/** The wordmark's font, sized for a pane `w` × `h` (canvas `font` syntax). */
export function wordmarkFont(w: number, h: number, family: string): string {
  const size = Math.round(Math.min(h * NIGHT.transomY * 0.62, w * 0.085));
  return `700 ${size}px ${family}`;
}

/**
 * Condensation on the inside of the panes: thick in the fanlight, gathering along the bottom of
 * the casements and in the corners; `wordmark`, when given, wiped through it by a finger, with
 * the water it pushed running down from the letters. Static: drawn on resize and once the
 * wordmark's font is in.
 */
export function drawFog(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  wordmark: string | null,
  family: string,
): void {
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  const top = NIGHT.transomY * h;

  const fan = ctx.createLinearGradient(0, 0, 0, top);
  fan.addColorStop(0, 'rgba(150, 160, 166, 0.09)');
  fan.addColorStop(1, 'rgba(150, 160, 166, 0.05)');
  ctx.fillStyle = fan;
  ctx.fillRect(0, 0, w, top);
  // Mist gathers unevenly: soft patches, thickest where the name was breathed onto the glass.
  for (let i = 0; i < 26; i++) {
    const px = hash(i + 101) * w;
    const py = hash(i + 202) * top;
    const pr = (0.06 + hash(i + 303) * 0.12) * w;
    const patch = ctx.createRadialGradient(px, py, 0, px, py, pr);
    patch.addColorStop(0, `rgba(160, 168, 174, ${(0.03 + hash(i + 404) * 0.05).toFixed(3)})`);
    patch.addColorStop(1, 'rgba(160, 168, 174, 0)');
    ctx.fillStyle = patch;
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
  const breath = ctx.createRadialGradient(w / 2, top * 0.5, 0, w / 2, top * 0.5, w * 0.3);
  breath.addColorStop(0, 'rgba(170, 176, 180, 0.13)');
  breath.addColorStop(1, 'rgba(170, 176, 180, 0)');
  ctx.fillStyle = breath;
  ctx.fillRect(0, 0, w, top);
  // The mist is a field of tiny droplets: a fine speckle, densest in the fanlight.
  const specks = Math.round((w * h) / 260);
  for (let i = 0; i < specks; i++) {
    const sx = hash(i * 1.37 + 0.11) * w;
    const sy = hash(i * 2.71 + 0.53) ** 1.6 * h;
    const a = (sy < top ? 0.16 : 0.08) * hash(i * 0.91 + 0.29);
    ctx.fillStyle = `rgba(190, 196, 200, ${a.toFixed(3)})`;
    ctx.fillRect(sx, sy, 1, 1);
  }

  const low = ctx.createLinearGradient(0, top, 0, h);
  low.addColorStop(0, 'rgba(150, 160, 166, 0.04)');
  low.addColorStop(0.7, 'rgba(150, 160, 166, 0.08)');
  low.addColorStop(1, 'rgba(150, 160, 166, 0.22)');
  ctx.fillStyle = low;
  ctx.fillRect(0, top, w, h - top);
  for (const [cx, cy] of [
    [0, h],
    [w, h],
    [0, top],
    [w, top],
  ] as const) {
    const corner = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 0.3);
    corner.addColorStop(0, 'rgba(150, 160, 166, 0.16)');
    corner.addColorStop(1, 'rgba(150, 160, 166, 0)');
    ctx.fillStyle = corner;
    ctx.fillRect(0, top, w, h - top);
  }

  if (wordmark) {
    ctx.beginPath();
    ctx.rect(0, 0, w, top);
    ctx.clip();
    ctx.font = wordmarkFont(w, h, family);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = Number.parseInt(ctx.font, 10) || 48;
    const cy = top * 0.52;
    // The wipe: soft-edged, not quite clean.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.shadowColor = 'rgba(0, 0, 0, 1)';
    ctx.shadowBlur = size * 0.14;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillText(wordmark, w / 2, cy);
    ctx.shadowBlur = 0;
    // Water pushed off the strokes runs down from the bottoms of the letters.
    const span = ctx.measureText(wordmark).width;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    for (let i = 0; i < 9; i++) {
      const x = w / 2 - span * 0.46 + hash(i + 7) * span * 0.92;
      const y0 = cy + size * 0.18;
      ctx.lineWidth = 1.2 + hash(i + 19) * 2;
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x + (hash(i + 3) - 0.5) * 3, y0 + size * (0.25 + hash(i + 31) * 0.9));
      ctx.stroke();
    }
    // The water left at the wiped edges catches a little light.
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(205, 210, 214, 0.09)';
    ctx.strokeText(wordmark, w / 2, cy);
  }
  ctx.restore();
}
