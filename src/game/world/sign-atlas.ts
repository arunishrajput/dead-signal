import type { SignKind } from '@content/schemas/roadside.schema';
import type { Rng } from '@engine/procgen';
import { createRng, hashSeed } from '@engine/procgen';
import { CanvasTexture, SRGBColorSpace } from 'three/webgpu';

/** One board to paint: its size, how it's painted, and its lines (Devanagari or Latin). */
export type BoardFace = {
  readonly key: string;
  readonly kind: SignKind | 'plaque';
  readonly sizeM: readonly [number, number];
  readonly lines: readonly { readonly text: string; readonly size: number }[];
};

/** Where a face landed in the atlas, in UV (v up, as three samples it). */
export type AtlasCell = {
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
};

export type SignAtlas = {
  readonly texture: CanvasTexture;
  readonly cells: ReadonlyMap<string, AtlasCell>;
  /** A plain painted-metal patch for the boards' backs and edges. */
  readonly back: AtlasCell;
  dispose(): void;
};

export type SignFonts = {
  /** Printed road signs. */
  readonly road: string;
  /** Hand-painted shop boards. */
  readonly painted: string;
};

type Style = {
  readonly ground: string;
  readonly ink: string;
  readonly border: string | null;
  readonly font: 'road' | 'painted';
};

/** Road signs as the 1990s PWD painted them; shop boards in bright enamel. */
const STYLES: Readonly<Record<SignKind | 'plaque', Style>> = {
  route: { ground: '#145a36', ink: '#f2f0e8', border: '#f2f0e8', font: 'road' },
  caution: { ground: '#e3b425', ink: '#141210', border: '#141210', font: 'road' },
  welcome: { ground: '#1c4a8c', ink: '#f2f0e8', border: '#f2f0e8', font: 'road' },
  restricted: { ground: '#f0ede4', ink: '#a5161a', border: '#a5161a', font: 'road' },
  shop: { ground: '#b3241d', ink: '#f6e7b0', border: null, font: 'painted' },
  plaque: { ground: '#e9e6dc', ink: '#161412', border: null, font: 'road' },
};
/** Shop boards rotate through these (by key), so neighbours differ. */
const SHOP_GROUNDS = ['#b3241d', '#1e4d8f', '#e0a91f', '#2d6b3a'] as const;
const SHOP_INKS = ['#f6e7b0', '#f6e7b0', '#1a1410', '#f6e7b0'] as const;

const PAD_PX = 6;

/**
 * Paints every sign face into one canvas texture (P5.7): boards packed in shelves at `pxPerM`,
 * each painted by its kind (ground, border, centred lines fitted to the width, Devanagari and
 * Latin from the same font), then weathered: faded, dirt-speckled, streaked from the top, rusted
 * at the edges. Deterministic per key. Needs the fonts loaded (the asset system's `font` assets).
 */
export function createSignAtlas(
  faces: readonly BoardFace[],
  fonts: SignFonts,
  options: { readonly pxPerM: number; readonly atlasPx: number },
): SignAtlas {
  const size = options.atlasPx;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('[signs] no 2D canvas');
  ctx.fillStyle = '#8c8b86';
  ctx.fillRect(0, 0, size, size);

  // Shelf packing, tallest first; the back patch is a small cell of its own.
  const order = [...faces].sort((a, b) => b.sizeM[1] - a.sizeM[1]);
  const cells = new Map<string, AtlasCell>();
  let x = 0;
  let y = 0;
  let shelf = 0;
  const place = (w: number, h: number): [number, number] => {
    if (x + w + PAD_PX > size) {
      x = 0;
      y += shelf + PAD_PX;
      shelf = 0;
    }
    if (y + h > size) throw new Error('[signs] atlas full');
    const at: [number, number] = [x, y];
    x += w + PAD_PX;
    shelf = Math.max(shelf, h);
    return at;
  };
  const toCell = (px: number, py: number, w: number, h: number): AtlasCell => ({
    u0: px / size,
    u1: (px + w) / size,
    v0: 1 - (py + h) / size,
    v1: 1 - py / size,
  });
  for (const face of order) {
    const w = Math.round(face.sizeM[0] * options.pxPerM);
    const h = Math.round(face.sizeM[1] * options.pxPerM);
    const [px, py] = place(w, h);
    const rng = createRng(hashSeed('sign', face.key));
    paintFace(ctx, face, px, py, w, h, fonts, rng);
    weather(ctx, px, py, w, h, face.kind === 'plaque' ? 0.6 : 1, rng);
    cells.set(face.key, toCell(px, py, w, h));
  }
  const [bx, by] = place(32, 32);
  ctx.fillStyle = '#7d7c77';
  ctx.fillRect(bx, by, 32, 32);

  const texture = new CanvasTexture(canvas);
  texture.name = 'sign atlas';
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return {
    texture,
    cells,
    back: toCell(bx + 4, by + 4, 24, 24),
    dispose: () => texture.dispose(),
  };
}

function paintFace(
  ctx: CanvasRenderingContext2D,
  face: BoardFace,
  x: number,
  y: number,
  w: number,
  h: number,
  fonts: SignFonts,
  rng: Rng,
): void {
  const base = STYLES[face.kind];
  const shop = face.kind === 'shop' ? Math.floor(rng.next() * SHOP_GROUNDS.length) : -1;
  const ground = shop >= 0 ? (SHOP_GROUNDS[shop] ?? base.ground) : base.ground;
  const ink = shop >= 0 ? (SHOP_INKS[shop] ?? base.ink) : base.ink;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = ground;
  ctx.fillRect(x, y, w, h);
  const unit = Math.min(w, h);
  if (base.border) {
    const inset = unit * 0.045;
    ctx.strokeStyle = base.border;
    ctx.lineWidth = unit * 0.03;
    ctx.strokeRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
  }
  if (face.kind === 'restricted') {
    // A red band behind the first two lines.
    ctx.fillStyle = base.ink;
    ctx.fillRect(x + unit * 0.06, y + unit * 0.06, w - unit * 0.12, h * 0.42);
  }
  // Lines stacked in their shares of the height, centred, shrunk to fit the width.
  const family = base.font === 'road' ? fonts.road : fonts.painted;
  const total = face.lines.reduce((n, l) => n + l.size, 0);
  const gap = Math.max(0, (0.86 - total) / (face.lines.length + 1));
  let cy = y + h * (0.07 + gap);
  face.lines.forEach((line, i) => {
    const lineH = line.size * h;
    // Fit the letters' ink (not the font's em box: Devanagari fonts leave room for matras) to
    // the line's height, and the line to the board's width.
    const probe = 100;
    ctx.font = `700 ${probe}px "${family}"`;
    const m = ctx.measureText(line.text);
    const inkH = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
    const px = probe * Math.min((lineH * 0.9) / inkH, (w * 0.88) / Math.max(1, m.width));
    ctx.font = `700 ${px.toFixed(1)}px "${family}"`;
    const fit = ctx.measureText(line.text);
    const onBand = face.kind === 'restricted' && i < 2;
    ctx.fillStyle = onBand ? '#f0ede4' : ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const jitter = base.font === 'painted' ? (rng.next() - 0.5) * 0.04 : 0;
    ctx.save();
    ctx.translate(x + w / 2, cy + lineH / 2);
    ctx.rotate(jitter);
    ctx.fillText(line.text, 0, (fit.actualBoundingBoxAscent - fit.actualBoundingBoxDescent) / 2);
    ctx.restore();
    cy += lineH + h * gap;
  });
  ctx.restore();
}

/** Eleven years of monsoon: faded paint, grime, streaks from the top edge, rust at the rim. */
function weather(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  amount: number,
  rng: Rng,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = `rgba(214, 208, 190, ${0.12 * amount})`;
  ctx.fillRect(x, y, w, h);
  const area = (w * h) / 2500;
  for (let i = 0; i < area * 3 * amount; i++) {
    const r = 1 + rng.next() * rng.next() * 9;
    ctx.fillStyle = `rgba(52, 40, 28, ${(0.08 + rng.next() * 0.22) * amount})`;
    ctx.beginPath();
    ctx.arc(x + rng.next() * w, y + rng.next() * h, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < (w / 18) * amount; i++) {
    const sx = x + rng.next() * w;
    const len = h * (0.2 + rng.next() * 0.7);
    const grad = ctx.createLinearGradient(sx, y, sx, y + len);
    grad.addColorStop(0, `rgba(60, 46, 30, ${0.25 * amount})`);
    grad.addColorStop(1, 'rgba(60, 46, 30, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(sx, y, 1 + rng.next() * 3, len);
  }
  const rim = Math.max(2, Math.min(w, h) * 0.025);
  for (let i = 0; i < ((w + h) / 24) * amount; i++) {
    const along = rng.next();
    const edge = rng.next();
    const px = edge < 0.5 ? x + along * w : edge < 0.75 ? x : x + w;
    const py = edge < 0.25 ? y : edge < 0.5 ? y + h : y + along * h;
    ctx.fillStyle = `rgba(110, 60, 28, ${(0.12 + rng.next() * 0.25) * amount})`;
    ctx.beginPath();
    ctx.arc(px, py, rim * (0.4 + rng.next()), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
