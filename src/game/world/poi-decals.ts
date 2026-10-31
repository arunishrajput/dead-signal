import type { DecalKind, DecalMotif, PrefabDecalSpec } from '@content/schemas/prefab.schema';
import { PREFAB_DEFAULTS } from '@content/schemas/prefab.schema';
import { WETNESS_TUNING } from '@content/tuning/wetness';
import type { Rng } from '@engine/procgen';
import { createRng, hashSeed } from '@engine/procgen';
import { wetMaterial } from '@engine/render/tsl/wetness';
import { objectFadeMask } from '@game/buildings/kit-materials';
import type { PrefabDecal } from '@game/buildings/prefab-expand';
import { float, texture, uniform, uv, vec4 } from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  MeshStandardNodeMaterial,
  SRGBColorSpace,
} from 'three/webgpu';
import type { AtlasCell } from './sign-atlas';

/**
 * Painted surfaces on POI walls (P10.6, ARCHITECTURE §10.4): hand-painted shop boards, fictional
 * film posters and wall calendars with generic devotional-style art (GDD §13–14: a lotus, a sun, a
 * lamp; never a deity's likeness). Every placed prefab's decals are painted once at load into one
 * canvas atlas with the bundled fonts (Kalam for hand-painting, Mukta for print; Devanagari shaped
 * by the browser) and weathered like the roadside signs (`sign-atlas.ts`): boards faded, grimed,
 * streaked and rusting at the rim; paper sun-bleached, specked, posters torn (alpha: the material
 * drops what's gone). A POI draws its decals as one mesh per layer: paper is a quad `gapM` off its
 * wall, a board a plank `boardDepthM` thick against it.
 */

/** What the atlas paints for one decal; `key` is `decalKey(poi, id, index)` (`prefab-expand.ts`). */
export type DecalFace = Pick<
  PrefabDecalSpec,
  'kind' | 'sizeM' | 'lines' | 'art' | 'paint' | 'month'
> & {
  readonly key: string;
};

/** The CSS families to paint with (the loaded `font` assets, or a fallback). */
export type DecalFonts = {
  /** Hand-painted boards and poster titles. */
  readonly painted: string;
  /** Print: calendars, poster credits. */
  readonly print: string;
};

/** The bundled fonts (P5.7). */
export const DECAL_FONTS = { painted: 'font/kalam-bold-01', print: 'font/mukta-bold-01' } as const;

export type PixelRect = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};

/** Where every decal lands in a square atlas of `size` px, and the plain patch for boards' edges. */
export type DecalLayout = {
  readonly size: number;
  readonly rects: ReadonlyMap<string, PixelRect>;
  readonly back: PixelRect;
};

export type DecalAtlas = {
  readonly texture: CanvasTexture;
  readonly size: number;
  readonly cells: ReadonlyMap<string, AtlasCell>;
  /** A plain weathered-plank patch: boards' edges. */
  readonly back: AtlasCell;
  dispose(): void;
};

type Defaults = typeof PREFAB_DEFAULTS.decals;

/** Space between cells (mip levels blend neighbours), the edge patch's size, the smallest atlas. */
const PAD_PX = 8;
const BACK_PX = 16;
const MIN_ATLAS_PX = 256;
const BACK_KEY = '#back';
const BACK_COLOR = '#4a3f33';

// ── Packing (pure) ─────────────────────────────────────────────────────────────────────────

/** A decal's size in the atlas: its metres at its kind's resolution. */
export function decalPixels(
  face: Pick<DecalFace, 'kind' | 'sizeM'>,
  d: Defaults = PREFAB_DEFAULTS.decals,
): [number, number] {
  const ppm = d.pxPerM[face.kind];
  return [
    Math.max(4, Math.round(face.sizeM[0] * ppm)),
    Math.max(4, Math.round(face.sizeM[1] * ppm)),
  ];
}

/**
 * Shelf packing, tallest first, into the smallest power-of-two square (≥ 256 px) that holds every
 * cell `PAD_PX` apart plus the edge patch. Throws on a duplicate key or past `maxPx`.
 */
export function packDecals(
  items: readonly { readonly key: string; readonly w: number; readonly h: number }[],
  maxPx: number,
): DecalLayout {
  const keys = new Set<string>();
  for (const it of items) {
    if (keys.has(it.key) || it.key === BACK_KEY)
      throw new Error(`[decals] duplicate key ${it.key}`);
    keys.add(it.key);
  }
  const order = [...items, { key: BACK_KEY, w: BACK_PX, h: BACK_PX }].sort(
    (a, b) => b.h - a.h || b.w - a.w || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
  for (let size = MIN_ATLAS_PX; size <= maxPx; size *= 2) {
    const rects = shelves(order, size);
    if (!rects) continue;
    const back = rects.get(BACK_KEY);
    rects.delete(BACK_KEY);
    if (back) return { size, rects, back };
  }
  throw new Error(`[decals] ${items.length} decals don't fit a ${maxPx} px atlas`);
}

function shelves(
  order: readonly { readonly key: string; readonly w: number; readonly h: number }[],
  size: number,
): Map<string, PixelRect> | null {
  const rects = new Map<string, PixelRect>();
  let x = PAD_PX;
  let y = PAD_PX;
  let shelf = 0;
  for (const it of order) {
    if (it.w + 2 * PAD_PX > size) return null;
    if (x + it.w + PAD_PX > size) {
      x = PAD_PX;
      y += shelf + PAD_PX;
      shelf = 0;
    }
    if (y + it.h + PAD_PX > size) return null;
    rects.set(it.key, { x, y, w: it.w, h: it.h });
    x += it.w + PAD_PX;
    shelf = Math.max(shelf, it.h);
  }
  return rects;
}

/** A pixel rect as UVs (v up, as three samples a flipped canvas). */
export const cellOf = (r: PixelRect, size: number): AtlasCell => ({
  u0: r.x / size,
  u1: (r.x + r.w) / size,
  v0: 1 - (r.y + r.h) / size,
  v1: 1 - r.y / size,
});

// ── Painting ───────────────────────────────────────────────────────────────────────────────

type Ctx = CanvasRenderingContext2D;
type Painter = (ctx: Ctx, face: DecalFace, r: PixelRect, fonts: DecalFonts, rng: Rng) => void;
/** A motif drawn to fit (x, y, w, h), centred. */
export type MotifPainter = (ctx: Ctx, x: number, y: number, w: number, h: number, rng: Rng) => void;

/** Each kind's ground when the prefab gives no `paint`. */
const GROUNDS: Readonly<Record<DecalKind, string>> = {
  board: '#1e4d8f',
  poster: '#3b2440',
  calendar: '#a8432a',
};
const INK = { dark: '#1a1410', light: '#f3e6bf', red: '#b3241d', yellow: '#f2c94c' } as const;
const PAPER = '#ece5d3';

const MONTHS_HI = [
  'जनवरी',
  'फ़रवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितंबर',
  'अक्टूबर',
  'नवंबर',
  'दिसंबर',
] as const;
const MONTHS_EN = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
] as const;
const WEEKDAYS_HI = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'] as const;

/** A month's sheet: its names, the weekday of the 1st (0 Sunday) and its length. Pure. */
export function monthSheet(month: string): {
  readonly hi: string;
  readonly en: string;
  readonly year: number;
  readonly firstWeekday: number;
  readonly days: number;
} {
  const [ys, ms] = month.split('-');
  const year = Number(ys);
  const m = Number(ms) - 1;
  return {
    hi: MONTHS_HI[m] ?? '',
    en: MONTHS_EN[m] ?? '',
    year,
    firstWeekday: new Date(Date.UTC(year, m, 1)).getUTCDay(),
    days: new Date(Date.UTC(year, m + 1, 0)).getUTCDate(),
  };
}

/** Relative luminance of a `#rrggbb` (sRGB, roughly). */
const luminance = (hex: string): number => {
  const n = Number.parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/** `#rrggbb` scaled toward black (k < 1) as an `rgb()` string. */
const shade = (hex: string, k: number): string => {
  const n = Number.parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(Math.min(255, v * k));
  return `rgb(${c((n >> 16) & 255)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
};

/** Paints every face into its rect (and the edge patch). Deterministic per key. */
export function paintDecalAtlas(
  ctx: Ctx,
  faces: readonly DecalFace[],
  layout: DecalLayout,
  fonts: DecalFonts,
): void {
  ctx.clearRect(0, 0, layout.size, layout.size);
  for (const face of faces) {
    const r = layout.rects.get(face.key);
    if (!r) continue;
    PAINTERS[face.kind](ctx, face, r, fonts, createRng(hashSeed('decal', face.key)));
  }
  const b = layout.back;
  ctx.fillStyle = BACK_COLOR;
  ctx.fillRect(b.x - PAD_PX / 2, b.y - PAD_PX / 2, b.w + PAD_PX, b.h + PAD_PX);
}

/** Lines stacked in their shares of `area`'s height, centred, shrunk to fit its width. */
function drawLines(
  ctx: Ctx,
  lines: DecalFace['lines'],
  area: PixelRect,
  family: (i: number) => string,
  color: (i: number) => string,
  rng: Rng,
  o: { readonly jitter: number; readonly outline?: string } = { jitter: 0 },
): void {
  if (lines.length === 0) return;
  const total = lines.reduce((n, l) => n + l.size, 0);
  const gap = Math.max(0, (1 - total) / (lines.length + 1));
  let cy = area.y + area.h * gap;
  lines.forEach((line, i) => {
    const lineH = line.size * area.h;
    // Fit the letters' ink (Devanagari fonts leave room for matras) to the line, the line to the width.
    const probe = 100;
    ctx.font = `700 ${probe}px "${family(i)}"`;
    const m = ctx.measureText(line.text);
    const inkH = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
    const px = probe * Math.min((lineH * 0.92) / inkH, (area.w * 0.94) / Math.max(1, m.width));
    ctx.font = `700 ${px.toFixed(1)}px "${family(i)}"`;
    const fit = ctx.measureText(line.text);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.save();
    ctx.translate(area.x + area.w / 2, cy + lineH / 2);
    ctx.rotate((rng.next() - 0.5) * o.jitter);
    const base = (fit.actualBoundingBoxAscent - fit.actualBoundingBoxDescent) / 2;
    if (o.outline && i === 0) {
      ctx.strokeStyle = o.outline;
      ctx.lineWidth = px * 0.09;
      ctx.lineJoin = 'round';
      ctx.strokeText(line.text, 0, base);
    }
    ctx.fillStyle = color(i);
    ctx.fillText(line.text, 0, base);
    ctx.restore();
    cy += lineH + area.h * gap;
  });
}

const clipTo = (ctx: Ctx, r: PixelRect): void => {
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
};

/** A hand-painted tin board: enamel ground, a pinstripe, its art and lettering, then rust. */
const paintBoard: Painter = (ctx, face, r, fonts, rng) => {
  const ground = face.paint ?? GROUNDS.board;
  const light = luminance(ground) > 0.45;
  const ink = light ? INK.dark : INK.light;
  const accent = light ? INK.red : INK.yellow;
  ctx.save();
  // Grown by half the padding: far mip levels keep the board's edge opaque.
  ctx.fillStyle = ground;
  ctx.fillRect(r.x - PAD_PX / 2, r.y - PAD_PX / 2, r.w + PAD_PX, r.h + PAD_PX);
  clipTo(ctx, r);
  // Brush strokes in the enamel.
  for (let i = 0; i < r.h / 3; i++) {
    ctx.fillStyle = `rgba(${light ? '0, 0, 0' : '255, 255, 255'}, ${0.02 + rng.next() * 0.03})`;
    ctx.fillRect(r.x, r.y + rng.next() * r.h, r.w, 1 + rng.next() * 2);
  }
  const unit = Math.min(r.w, r.h);
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2, unit * 0.03);
  const inset = unit * 0.06;
  ctx.strokeRect(r.x + inset, r.y + inset, r.w - inset * 2, r.h - inset * 2);
  let area: PixelRect = {
    x: r.x + unit * 0.1,
    y: r.y + unit * 0.1,
    w: r.w - unit * 0.2,
    h: r.h - unit * 0.2,
  };
  if (face.art) {
    const motif = MOTIFS[face.art];
    if (area.w >= area.h * 1.6 || face.lines.length === 0) {
      const s = face.lines.length === 0 ? area.w : area.h;
      motif(ctx, area.x, area.y, s, area.h, rng);
      area = { ...area, x: area.x + s * 1.05, w: area.w - s * 1.05 };
    } else {
      const ah = area.h * 0.58;
      motif(ctx, area.x, area.y, area.w, ah, rng);
      area = { ...area, y: area.y + ah, h: area.h - ah };
    }
  }
  drawLines(
    ctx,
    face.lines,
    area,
    () => fonts.painted,
    (i) => (i === 0 ? accent : ink),
    rng,
    { jitter: 0.035 },
  );
  ctx.restore();
  weatherBoard(ctx, r, rng);
};

/** A printed film poster: dusk ground, a big picture, a hand-lettered title, credits, torn. */
const paintPoster: Painter = (ctx, face, r, fonts, rng) => {
  const ground = face.paint ?? GROUNDS.poster;
  ctx.save();
  clipTo(ctx, r);
  const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
  g.addColorStop(0, shade(ground, 0.45));
  g.addColorStop(0.65, ground);
  g.addColorStop(1, shade(ground, 0.7));
  ctx.fillStyle = g;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  const artH = face.lines.length > 0 ? r.h * 0.62 : r.h;
  if (face.art) MOTIFS[face.art](ctx, r.x + r.w * 0.05, r.y + r.h * 0.04, r.w * 0.9, artH, rng);
  drawLines(
    ctx,
    face.lines,
    { x: r.x + r.w * 0.05, y: r.y + artH, w: r.w * 0.9, h: r.h - artH - r.h * 0.03 },
    (i) => (i === 0 ? fonts.painted : fonts.print),
    (i) => (i === 0 ? '#f4d03f' : '#efe6cf'),
    rng,
    { jitter: 0.02, outline: '#3a0e0e' },
  );
  ctx.restore();
  weatherPaper(ctx, r, rng, { fade: 0.22, specks: 1.4, wrinkles: 6 });
  tear(ctx, r, rng);
};

/** A wall calendar: a picture panel, the shop's name, the month and its day grid; a nail hole. */
const paintCalendar: Painter = (ctx, face, r, fonts, rng) => {
  const ground = face.paint ?? GROUNDS.calendar;
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.fillRect(r.x - PAD_PX / 2, r.y - PAD_PX / 2, r.w + PAD_PX, r.h + PAD_PX);
  clipTo(ctx, r);
  const m = r.w * 0.07;
  const panel = { x: r.x + m, y: r.y + r.h * 0.07, w: r.w - 2 * m, h: r.h * 0.48 };
  ctx.fillStyle = ground;
  ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
  if (face.art) MOTIFS[face.art](ctx, panel.x, panel.y, panel.w, panel.h, rng);
  ctx.strokeStyle = '#c9a248';
  ctx.lineWidth = Math.max(2, r.w * 0.015);
  ctx.strokeRect(panel.x, panel.y, panel.w, panel.h);
  let y = panel.y + panel.h + r.h * 0.015;
  const headerH = face.lines.length > 0 ? r.h * 0.1 : 0;
  drawLines(
    ctx,
    face.lines,
    { x: panel.x, y, w: panel.w, h: headerH },
    () => fonts.print,
    () => INK.red,
    rng,
  );
  y += headerH;
  if (face.month) {
    const sheet = monthSheet(face.month);
    const nameH = r.h * 0.07;
    drawLines(
      ctx,
      [{ text: `${sheet.hi} ${sheet.year}  ·  ${sheet.en}`, size: 0.9 }],
      { x: panel.x, y, w: panel.w, h: nameH },
      () => fonts.print,
      () => INK.dark,
      rng,
    );
    y += nameH;
    const rows = Math.ceil((sheet.firstWeekday + sheet.days) / 7);
    const cellW = panel.w / 7;
    const cellH = (r.y + r.h * 0.97 - y) / (rows + 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${(cellH * 0.55).toFixed(1)}px "${fonts.print}"`;
    WEEKDAYS_HI.forEach((d, i) => {
      ctx.fillStyle = i === 0 ? INK.red : INK.dark;
      ctx.fillText(d, panel.x + cellW * (i + 0.5), y + cellH * 0.5, cellW * 0.95);
    });
    ctx.strokeStyle = 'rgba(26, 20, 16, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(panel.x, y + cellH);
    ctx.lineTo(panel.x + panel.w, y + cellH);
    ctx.stroke();
    ctx.font = `700 ${(cellH * 0.62).toFixed(1)}px "${fonts.print}"`;
    for (let day = 1; day <= sheet.days; day++) {
      const k = sheet.firstWeekday + day - 1;
      const col = k % 7;
      const row = Math.floor(k / 7);
      ctx.fillStyle = col === 0 ? INK.red : INK.dark;
      ctx.fillText(`${day}`, panel.x + cellW * (col + 0.5), y + cellH * (row + 1.5));
    }
  }
  ctx.restore();
  weatherPaper(ctx, r, rng, { fade: 0.12, specks: 0.6, wrinkles: 2 });
  // The nail hole.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(r.x + r.w / 2, r.y + r.h * 0.035, Math.max(2, r.w * 0.018), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

const PAINTERS: Readonly<Record<DecalKind, Painter>> = {
  board: paintBoard,
  poster: paintPoster,
  calendar: paintCalendar,
};

// ── Weathering ─────────────────────────────────────────────────────────────────────────────

/** Eleven monsoons on tin: faded enamel, grime, streaks from the top, rust at the rim. */
function weatherBoard(ctx: Ctx, r: PixelRect, rng: Rng): void {
  ctx.save();
  clipTo(ctx, r);
  ctx.fillStyle = 'rgba(214, 208, 190, 0.13)';
  ctx.fillRect(r.x, r.y, r.w, r.h);
  const area = (r.w * r.h) / 2500;
  for (let i = 0; i < area * 3; i++) {
    ctx.fillStyle = `rgba(52, 40, 28, ${0.08 + rng.next() * 0.22})`;
    ctx.beginPath();
    ctx.arc(r.x + rng.next() * r.w, r.y + rng.next() * r.h, 1 + rng.next() * rng.next() * 8, 0, 7);
    ctx.fill();
  }
  for (let i = 0; i < r.w / 16; i++) {
    const sx = r.x + rng.next() * r.w;
    const len = r.h * (0.2 + rng.next() * 0.75);
    const grad = ctx.createLinearGradient(sx, r.y, sx, r.y + len);
    grad.addColorStop(0, 'rgba(92, 52, 24, 0.32)');
    grad.addColorStop(1, 'rgba(92, 52, 24, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(sx, r.y, 1 + rng.next() * 3, len);
  }
  const rim = Math.max(2, Math.min(r.w, r.h) * 0.03);
  for (let i = 0; i < (r.w + r.h) / 14; i++) {
    const along = rng.next();
    const edge = rng.next();
    const px = edge < 0.5 ? r.x + along * r.w : edge < 0.75 ? r.x : r.x + r.w;
    const py = edge < 0.25 ? r.y : edge < 0.5 ? r.y + r.h : r.y + along * r.h;
    ctx.fillStyle = `rgba(110, 58, 26, ${0.15 + rng.next() * 0.3})`;
    ctx.beginPath();
    ctx.arc(px, py, rim * (0.4 + rng.next()), 0, 7);
    ctx.fill();
  }
  ctx.restore();
}

/** Paper: sun-bleached toward the blues, fly specks, paste wrinkles, damp at the foot. */
function weatherPaper(
  ctx: Ctx,
  r: PixelRect,
  rng: Rng,
  o: { readonly fade: number; readonly specks: number; readonly wrinkles: number },
): void {
  ctx.save();
  clipTo(ctx, r);
  ctx.fillStyle = `rgba(206, 214, 204, ${o.fade})`;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  const damp = ctx.createLinearGradient(r.x, r.y + r.h * 0.7, r.x, r.y + r.h);
  damp.addColorStop(0, 'rgba(70, 58, 36, 0)');
  damp.addColorStop(1, `rgba(70, 58, 36, ${0.35 * o.fade + 0.08})`);
  ctx.fillStyle = damp;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  for (let i = 0; i < ((r.w * r.h) / 1800) * o.specks; i++) {
    ctx.fillStyle = `rgba(40, 32, 22, ${0.15 + rng.next() * 0.35})`;
    ctx.fillRect(
      r.x + rng.next() * r.w,
      r.y + rng.next() * r.h,
      1 + rng.next() * 2,
      1 + rng.next() * 2,
    );
  }
  for (let i = 0; i < o.wrinkles; i++) {
    const vertical = rng.next() < 0.5;
    const at = rng.next();
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.12 + rng.next() * 0.12})`;
    ctx.lineWidth = 1 + rng.next();
    ctx.beginPath();
    if (vertical) {
      const x = r.x + at * r.w;
      ctx.moveTo(x, r.y);
      ctx.bezierCurveTo(
        x + r.w * 0.04,
        r.y + r.h * 0.3,
        x - r.w * 0.04,
        r.y + r.h * 0.7,
        x,
        r.y + r.h,
      );
    } else {
      const y = r.y + at * r.h;
      ctx.moveTo(r.x, y);
      ctx.bezierCurveTo(
        r.x + r.w * 0.3,
        y - r.h * 0.03,
        r.x + r.w * 0.7,
        y + r.h * 0.03,
        r.x + r.w,
        y,
      );
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Bites out of a poster's corners and nicks along its edges (alpha: the wall shows through). */
function tear(ctx: Ctx, r: PixelRect, rng: Rng): void {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const corners: [number, number, number, number][] = [
    [r.x, r.y, 1, 1],
    [r.x + r.w, r.y, -1, 1],
    [r.x, r.y + r.h, 1, -1],
    [r.x + r.w, r.y + r.h, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    if (rng.next() < 0.45) continue;
    const a = r.w * (0.08 + rng.next() * 0.22);
    const b = r.h * (0.05 + rng.next() * 0.16);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + sx * a, cy);
    const steps = 5;
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      ctx.lineTo(
        cx + sx * a * (1 - t) + sx * (rng.next() - 0.5) * a * 0.25,
        cy + sy * b * t + sy * (rng.next() - 0.5) * b * 0.25,
      );
    }
    ctx.lineTo(cx, cy + sy * b);
    ctx.closePath();
    ctx.fill();
  }
  for (let i = 0; i < (r.w + r.h) / 40; i++) {
    const along = rng.next();
    const side = rng.int(0, 4);
    const size = Math.min(r.w, r.h) * (0.015 + rng.next() * 0.04);
    const px = side === 0 || side === 1 ? r.x + along * r.w : side === 2 ? r.x : r.x + r.w;
    const py = side === 2 || side === 3 ? r.y + along * r.h : side === 0 ? r.y : r.y + r.h;
    ctx.beginPath();
    ctx.moveTo(px - size, py - size);
    ctx.lineTo(px + size * (0.6 + rng.next()), py - size * 0.3);
    ctx.lineTo(px - size * 0.2, py + size * (0.6 + rng.next()));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ── Motifs: generic pictures, drawn with paths ─────────────────────────────────────────────

/** A pointed petal from (0, 0) up to (0, −len), `wid` at its widest, in the current frame. */
function petal(ctx: Ctx, len: number, wid: number): void {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(wid, -len * 0.25, wid * 0.8, -len * 0.7, 0, -len);
  ctx.bezierCurveTo(-wid * 0.8, -len * 0.7, -wid, -len * 0.25, 0, 0);
  ctx.closePath();
}

/** A pink lotus opening on dark water, a gold halo behind. */
const lotus: MotifPainter = (ctx, x, y, w, h) => {
  const s = Math.min(w, h);
  const cx = x + w / 2;
  const base = y + h / 2 + s * 0.2;
  ctx.save();
  const halo = ctx.createRadialGradient(cx, base - s * 0.2, s * 0.04, cx, base - s * 0.2, s * 0.5);
  halo.addColorStop(0, 'rgba(255, 228, 150, 0.95)');
  halo.addColorStop(1, 'rgba(255, 228, 150, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(30, 80, 100, 0.85)';
  ctx.lineWidth = Math.max(1, s * 0.014);
  for (let k = 0; k < 3; k++) {
    const wy = base + s * (0.07 + k * 0.06);
    ctx.beginPath();
    for (let t = 0; t <= 16; t++) {
      const px = cx - s * (0.42 - k * 0.06) + (t / 16) * s * (0.84 - k * 0.12);
      const py = wy + Math.sin(t * 1.4 + k) * s * 0.008;
      if (t === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#3f7d3a';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * s * 0.26, base + s * 0.03, s * 0.2, s * 0.045, side * 0.12, 0, 7);
    ctx.fill();
  }
  const rows: [readonly number[], number, number, string, string][] = [
    [[-1.15, -0.6, 0.6, 1.15], s * 0.34, s * 0.1, '#e7a0b6', '#93385a'],
    [[-0.32, 0, 0.32], s * 0.42, s * 0.12, '#f4c2d0', '#a3446a'],
  ];
  ctx.lineWidth = Math.max(1, s * 0.01);
  for (const [angles, len, wid, fill, stroke] of rows) {
    for (const a of angles) {
      ctx.save();
      ctx.translate(cx, base);
      ctx.rotate(a);
      petal(ctx, len, wid);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
};

/** A sun: a gold disc ringed by long and short rays (no face). */
const sun: MotifPainter = (ctx, x, y, w, h) => {
  const s = Math.min(w, h);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = s * 0.2;
  ctx.save();
  ctx.fillStyle = '#e8902a';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const len = i % 2 === 0 ? s * 0.47 : s * 0.36;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a - 0.11) * r, cy + Math.sin(a - 0.11) * r);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.lineTo(cx + Math.cos(a + 0.11) * r, cy + Math.sin(a + 0.11) * r);
    ctx.closePath();
    ctx.fill();
  }
  const disc = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 1.05);
  disc.addColorStop(0, '#fff2a8');
  disc.addColorStop(0.6, '#f2b02e');
  disc.addColorStop(1, '#d9701c');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.05, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#c4581a';
  ctx.lineWidth = Math.max(1, s * 0.012);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, 0, 7);
  ctx.stroke();
  ctx.restore();
};

/** A clay diya with its flame and glow. */
const lamp: MotifPainter = (ctx, x, y, w, h) => {
  const s = Math.min(w, h);
  const cx = x + w / 2;
  const base = y + h / 2 + s * 0.2;
  const fy = base - s * 0.18;
  ctx.save();
  const glow = ctx.createRadialGradient(cx, fy - s * 0.12, s * 0.02, cx, fy - s * 0.12, s * 0.48);
  glow.addColorStop(0, 'rgba(255, 214, 120, 0.95)');
  glow.addColorStop(1, 'rgba(255, 170, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  const flame = ctx.createLinearGradient(cx, fy - s * 0.34, cx, fy);
  flame.addColorStop(0, '#fff8d2');
  flame.addColorStop(1, '#f08a14');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.moveTo(cx, fy - s * 0.34);
  ctx.bezierCurveTo(cx + s * 0.1, fy - s * 0.18, cx + s * 0.07, fy - s * 0.02, cx, fy);
  ctx.bezierCurveTo(cx - s * 0.07, fy - s * 0.02, cx - s * 0.1, fy - s * 0.18, cx, fy - s * 0.34);
  ctx.fill();
  ctx.fillStyle = '#2b1a10';
  ctx.fillRect(cx - s * 0.006, fy - s * 0.01, s * 0.012, s * 0.05);
  ctx.fillStyle = '#b4532a';
  ctx.strokeStyle = '#5e2410';
  ctx.lineWidth = Math.max(1, s * 0.012);
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.3, base - s * 0.14);
  ctx.quadraticCurveTo(cx - s * 0.1, base + s * 0.16, cx + s * 0.22, base - s * 0.08);
  ctx.lineTo(cx + s * 0.38, base - s * 0.18);
  ctx.quadraticCurveTo(cx + s * 0.1, base - s * 0.16, cx - s * 0.3, base - s * 0.14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f1d38a';
  for (let k = 0; k < 5; k++) {
    ctx.beginPath();
    ctx.arc(
      cx - s * 0.17 + k * s * 0.08,
      base - s * 0.04 + Math.abs(k - 2) * -s * 0.012,
      s * 0.012,
      0,
      7,
    );
    ctx.fill();
  }
  ctx.restore();
};

/** A crescent moon over layered hills and deodars, stars: a night film's poster. */
const moon: MotifPainter = (ctx, x, y, w, h, rng) => {
  const s = Math.min(w, h);
  ctx.save();
  const sky = ctx.createLinearGradient(x, y, x, y + h);
  sky.addColorStop(0, '#0b1230');
  sky.addColorStop(1, '#30476f');
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#e8ecf5';
  for (let i = 0; i < 22; i++) {
    ctx.beginPath();
    ctx.arc(x + rng.next() * w, y + rng.next() * h * 0.55, s * (0.004 + rng.next() * 0.008), 0, 7);
    ctx.fill();
  }
  const mx = x + w * 0.68;
  const my = y + h * 0.26;
  const mr = s * 0.13;
  ctx.fillStyle = '#f3ecc8';
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, 7);
  ctx.fill();
  // The sky's own gradient over an offset disc cuts the crescent.
  ctx.fillStyle = sky;
  ctx.beginPath();
  ctx.arc(mx + mr * 0.45, my - mr * 0.2, mr * 0.9, 0, 7);
  ctx.fill();
  const ridges = ['#1d2b48', '#121c31', '#070b14'];
  ridges.forEach((color, k) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    for (let t = 0; t <= 24; t++) {
      const f = t / 24;
      const py =
        y +
        h * (0.6 + k * 0.1) +
        Math.sin(f * 6 + k * 2.1) * h * 0.04 +
        Math.sin(f * 15 + k) * h * 0.012;
      ctx.lineTo(x + f * w, py);
    }
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
  });
  ctx.fillStyle = '#05080f';
  for (const [fx, th] of [
    [0.16, 0.26],
    [0.24, 0.2],
    [0.82, 0.24],
  ] as const) {
    const tx = x + fx * w;
    const ty = y + h * 0.86;
    for (let k = 0; k < 4; k++) {
      const half = s * (0.07 - k * 0.013);
      const top = ty - h * th * ((k + 1) / 4);
      ctx.beginPath();
      ctx.moveTo(tx - half, top + h * th * 0.3);
      ctx.lineTo(tx, top);
      ctx.lineTo(tx + half, top + h * th * 0.3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillRect(tx - s * 0.006, ty - h * th * 0.2, s * 0.012, h * th * 0.2);
  }
  ctx.restore();
};

/** A red rose on its stem: a melodrama's poster. */
const rose: MotifPainter = (ctx, x, y, w, h) => {
  const s = Math.min(w, h);
  const cx = x + w / 2;
  const cy = y + h * 0.4;
  const R = s * 0.22;
  ctx.save();
  ctx.strokeStyle = '#2f5a2a';
  ctx.lineWidth = Math.max(2, s * 0.03);
  ctx.beginPath();
  ctx.moveTo(cx, cy + R * 0.7);
  ctx.bezierCurveTo(
    cx - s * 0.06,
    cy + s * 0.3,
    cx + s * 0.08,
    cy + s * 0.4,
    cx + s * 0.02,
    y + h * 0.97,
  );
  ctx.stroke();
  ctx.fillStyle = '#3d7a35';
  for (const [dx, dy, a] of [
    [-0.1, 0.36, -0.6],
    [0.1, 0.48, 0.5],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(cx + dx * s, cy + dy * s, s * 0.09, s * 0.035, a, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#9e1428';
  ctx.strokeStyle = '#4f0a15';
  ctx.lineWidth = Math.max(1, s * 0.01);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * R * 0.45, cy + Math.sin(a) * R * 0.4, R * 0.55, 0, 7);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#c62c45';
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.6, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#5c0c18';
  ctx.lineWidth = Math.max(1, s * 0.013);
  for (let k = 0; k < 5; k++) {
    const rr = R * (0.55 - k * 0.1);
    const a0 = k * 1.3;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a0) * R * 0.04 * k, cy + Math.sin(a0) * R * 0.04 * k, rr, a0, a0 + 4.2);
    ctx.stroke();
  }
  ctx.restore();
};

/** A glass of tea, steaming. */
const tea: MotifPainter = (ctx, x, y, w, h) => {
  const s = Math.min(w, h);
  const cx = x + w / 2;
  const top = y + h * 0.42;
  const bottom = y + h * 0.92;
  const tw = s * 0.2;
  const bw = s * 0.15;
  ctx.save();
  ctx.strokeStyle = 'rgba(240, 238, 230, 0.8)';
  ctx.lineWidth = Math.max(2, s * 0.022);
  ctx.lineCap = 'round';
  for (let k = -1; k <= 1; k++) {
    const sx = cx + k * s * 0.08;
    ctx.beginPath();
    ctx.moveTo(sx, top - s * 0.04);
    ctx.bezierCurveTo(
      sx + s * 0.06,
      top - s * 0.12,
      sx - s * 0.06,
      top - s * 0.2,
      sx + s * 0.02,
      top - s * 0.3,
    );
    ctx.stroke();
  }
  const glass = (inset: number) => {
    ctx.beginPath();
    ctx.moveTo(cx - tw + inset, top + inset);
    ctx.lineTo(cx + tw - inset, top + inset);
    ctx.lineTo(cx + bw - inset, bottom - inset);
    ctx.lineTo(cx - bw + inset, bottom - inset);
    ctx.closePath();
  };
  ctx.fillStyle = 'rgba(214, 226, 222, 0.55)';
  glass(0);
  ctx.fill();
  const chai = ctx.createLinearGradient(cx, top, cx, bottom);
  chai.addColorStop(0, '#c99862');
  chai.addColorStop(1, '#7d4f28');
  ctx.save();
  glass(s * 0.012);
  ctx.clip();
  ctx.fillStyle = chai;
  ctx.fillRect(cx - tw, top + (bottom - top) * 0.18, tw * 2, bottom - top);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = Math.max(1, s * 0.008);
  for (let k = -3; k <= 3; k++) {
    ctx.beginPath();
    ctx.moveTo(cx + k * tw * 0.27, top);
    ctx.lineTo(cx + k * bw * 0.27, bottom);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#e8e2d0';
  ctx.lineWidth = Math.max(1, s * 0.012);
  glass(0);
  ctx.stroke();
  ctx.restore();
};

const MOTIFS: Readonly<Record<DecalMotif, MotifPainter>> = { lotus, sun, lamp, moon, rose, tea };

/** Every motif's painter (tests: one per `DECAL_MOTIFS`). */
export const DECAL_MOTIF_PAINTERS: Readonly<Record<DecalMotif, MotifPainter>> = MOTIFS;

// ── The atlas, the meshes, the material ────────────────────────────────────────────────────

/**
 * Lays out and paints every decal (all placed prefabs') into one canvas texture. Needs the fonts
 * loaded (`DECAL_FONTS`, or fallback families).
 */
export function createDecalAtlas(
  faces: readonly DecalFace[],
  fonts: DecalFonts,
  d: Defaults = PREFAB_DEFAULTS.decals,
): DecalAtlas {
  const layout = packDecals(
    faces.map((f) => {
      const [w, h] = decalPixels(f, d);
      return { key: f.key, w, h };
    }),
    d.atlasMaxPx,
  );
  const canvas = document.createElement('canvas');
  canvas.width = layout.size;
  canvas.height = layout.size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('[decals] no 2D canvas');
  paintDecalAtlas(ctx, faces, layout, fonts);
  const texture = new CanvasTexture(canvas);
  texture.name = 'decal atlas';
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const cells = new Map<string, AtlasCell>();
  for (const [key, r] of layout.rects) cells.set(key, cellOf(r, layout.size));
  const b = layout.back;
  return {
    texture,
    size: layout.size,
    cells,
    back: cellOf({ x: b.x + 2, y: b.y + 2, w: b.w - 4, h: b.h - 4 }, layout.size),
    dispose: () => texture.dispose(),
  };
}

type V3 = readonly [number, number, number];

/**
 * One mesh's worth of decals (world space): paper a quad `gapM` off its wall, a board a box from
 * `gapM` to `gapM + boardDepthM` (no back face) showing the edge patch on its sides. `position`,
 * `normal`, `uv`, 16-bit index; null without any decal in the atlas.
 */
export function decalGeometry(
  decals: readonly PrefabDecal[],
  cells: ReadonlyMap<string, AtlasCell>,
  back: AtlasCell,
  d: Defaults = PREFAB_DEFAULTS.decals,
): BufferGeometry | null {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (const decal of decals) {
    const cell = cells.get(decal.key);
    if (!cell) continue;
    const a = decal.sizeM[0] / 2;
    const b = decal.sizeM[1] / 2;
    const z0 = d.gapM;
    const z1 = decal.kind === 'board' ? d.gapM + d.boardDepthM : d.gapM;
    const c = Math.cos(decal.yawRad);
    const s = Math.sin(decal.yawRad);
    const [px, py, pz] = decal.position;
    /** A face from four corners counter-clockwise seen from outside, its normal, its UV cell. */
    const quad = (corners: readonly V3[], n: V3, uvCell: AtlasCell): void => {
      const first = positions.length / 3;
      const uvAt: readonly [number, number][] = [
        [uvCell.u0, uvCell.v0],
        [uvCell.u1, uvCell.v0],
        [uvCell.u1, uvCell.v1],
        [uvCell.u0, uvCell.v1],
      ];
      corners.forEach(([x, y, z], k) => {
        positions.push(px + c * x + s * z, py + y, pz - s * x + c * z);
        normals.push(c * n[0] + s * n[2], n[1], -s * n[0] + c * n[2]);
        const t = uvAt[k] ?? [0, 0];
        uvs.push(t[0], t[1]);
      });
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    };
    quad(
      [
        [-a, -b, z1],
        [a, -b, z1],
        [a, b, z1],
        [-a, b, z1],
      ],
      [0, 0, 1],
      cell,
    );
    if (z1 === z0) continue;
    quad(
      [
        [a, -b, z1],
        [a, -b, z0],
        [a, b, z0],
        [a, b, z1],
      ],
      [1, 0, 0],
      back,
    );
    quad(
      [
        [-a, -b, z0],
        [-a, -b, z1],
        [-a, b, z1],
        [-a, b, z0],
      ],
      [-1, 0, 0],
      back,
    );
    quad(
      [
        [-a, b, z1],
        [a, b, z1],
        [a, b, z0],
        [-a, b, z0],
      ],
      [0, 1, 0],
      back,
    );
    quad(
      [
        [-a, -b, z0],
        [a, -b, z0],
        [a, -b, z1],
        [-a, -b, z1],
      ],
      [0, -1, 0],
      back,
    );
  }
  if (index.length === 0) return null;
  if (positions.length / 3 > 0xffff) throw new Error('[decals] too many decals for one mesh');
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(new BufferAttribute(new Uint16Array(index), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** A number from the drawn object's `userData` (default 1): `wet` 0 indoors. */
function objectNumber(key: 'wet'): Node<'float'> {
  return uniform(1).onObjectUpdate(({ object }) => {
    const value: unknown = object?.userData[key];
    return typeof value === 'number' ? value : 1;
  });
}

/**
 * The decals' material, shared by every POI and both layers: the atlas, cut by its alpha (torn
 * paper, a nail hole) and by the per-object Bayer fade (`userData.fade`, the interior's); wet by
 * the weather × `userData.wet` (exterior 1, interior 0).
 */
export function createDecalMaterial(o: {
  readonly map: Texture;
  readonly wetness: Node<'float'> | null;
}): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  m.name = 'decals';
  const t = texture(o.map, uv());
  m.colorNode = vec4(t.rgb, 1);
  m.roughnessNode = float(0.82);
  m.metalnessNode = float(0);
  m.maskNode = objectFadeMask().and(t.a.greaterThan(0.5));
  if (o.wetness) {
    wetMaterial(m, {
      wetness: o.wetness.mul(objectNumber('wet')),
      ...WETNESS_TUNING.materials.paint,
    });
  }
  return m;
}
