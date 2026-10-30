import { KIT } from '@content/buildings/kit';
import type { KitDef } from '@content/schemas/kit.schema';
import { Matrix4 } from 'three/webgpu';
import { buildKitPiece, onWallFace } from './kit';
import type { Paint, PlacedPiece } from './kit-batch';
import type { KitPieceSpec, KitSlot, OpeningSpec } from './kit-types';

/**
 * The `?level=kit` showcase (P10.1): three samples assembled by hand from kit pieces (P10.2's
 * prefabs and building expander will do this from data) and rows of every catalogue piece. Pure:
 * the level's markers in, placed pieces out. Fronts face +z (towards the spawn).
 */

type Markers = Readonly<Record<string, readonly [number, number, number]>>;
type Edge = 'back' | 'right' | 'front' | 'left';

/** Footprint edges, walked with the outside on the left: back faces −z, front +z. */
const EDGES: Readonly<
  Record<Edge, (w: number, d: number) => readonly [number, number, number, number]>
> = {
  back: (w) => [0, 0, w, 0],
  right: (w, d) => [w, 0, w, d],
  front: (w, d) => [w, d, 0, d],
  left: (_, d) => [0, d, 0, 0],
};

const translate = (x: number, y: number, z: number): Matrix4 =>
  new Matrix4().makeTranslation(x, y, z);
const turn = (yaw: number): Matrix4 => new Matrix4().makeRotationY(yaw);

/** A wall on a footprint edge: x along the edge from its start, outside facing out. */
function edgeMatrix(building: Matrix4, edge: Edge, w: number, d: number, y: number): Matrix4 {
  const [ax, az, bx, bz] = EDGES[edge](w, d);
  return building
    .clone()
    .multiply(translate(ax, y, az))
    .multiply(turn(Math.atan2(-(bz - az), bx - ax)));
}

type Storey = {
  readonly y: number;
  readonly height?: number;
  readonly thickness?: number;
  readonly plinth?: boolean;
  readonly outside?: KitSlot;
  readonly inside?: KitSlot;
  readonly openings: Partial<Record<Edge, readonly OpeningSpec[]>>;
};

function storeyWalls(
  building: Matrix4,
  w: number,
  d: number,
  s: Storey,
  paint: Paint,
  dims = KIT.dims,
): PlacedPiece[] {
  const t = s.thickness ?? dims.wallM;
  return (['back', 'right', 'front', 'left'] as const).map((edge) => {
    // Back and front run past the corners; the sides fit between them.
    const ext = edge === 'back' || edge === 'front' ? t / 2 : -t / 2;
    const spec: KitPieceSpec = {
      kind: 'wall',
      width: edge === 'back' || edge === 'front' ? w : d,
      extendStart: ext,
      extendEnd: ext,
      thickness: t,
      openings: s.openings[edge] ?? [],
      ...(s.height === undefined ? {} : { height: s.height }),
      ...(s.plinth ? { plinth: true } : {}),
      ...(s.outside ? { outside: s.outside } : {}),
      ...(s.inside ? { inside: s.inside } : {}),
    };
    return {
      piece: buildKitPiece(spec, dims),
      matrix: edgeMatrix(building, edge, w, d, s.y),
      paint,
      groundY: building.elements[13] ?? 0,
    };
  });
}

const piece = (spec: KitPieceSpec, matrix: Matrix4, paint?: Paint): PlacedPiece => ({
  piece: buildKitPiece(spec),
  matrix,
  groundY: matrix.elements[13] ?? 0,
  ...(paint ? { paint } : {}),
});

/** A two-storey lime-washed house: slate gable, a balcony over the door, chhajjas. */
function house(at: readonly [number, number, number], kit: KitDef): PlacedPiece[] {
  const W = 7;
  const D = 5;
  const H = kit.dims.storeyM;
  const b = translate(at[0], at[1], at[2]);
  const paint: Paint = { color: kit.palette.skyBlue ?? '#86a9c2', peel: 0.35 };
  const window = (x: number, o: Partial<OpeningSpec> = {}): OpeningSpec => ({
    kind: 'window',
    x,
    width: 1,
    ...o,
  });
  const out = [
    ...storeyWalls(
      b,
      W,
      D,
      {
        y: 0,
        plinth: true,
        openings: {
          front: [
            window(1, { bars: true, shutters: 'open' }),
            { kind: 'door', x: 3, width: 1 },
            window(5, { bars: true, shutters: 'open' }),
          ],
          back: [window(3, { shutters: 'closed' })],
          right: [window(2.5, { bars: true })],
          left: [window(2, { shutters: 'open', glass: false })],
        },
      },
      paint,
    ),
    piece({ kind: 'slab', width: W, depth: D }, b.clone().multiply(translate(0, H, 0)), paint),
    ...storeyWalls(
      b,
      W,
      D,
      {
        y: H,
        openings: {
          front: [
            window(1, { shutters: 'closed' }),
            { kind: 'door', x: 3, width: 1 },
            window(5, { shutters: 'open' }),
          ],
          back: [window(1.5), window(4.5, { bars: true })],
          right: [window(2)],
          left: [window(2, { shutters: 'closed' })],
        },
      },
      paint,
    ),
    piece(
      { kind: 'roof', style: 'slate', width: W, depth: D },
      b.clone().multiply(translate(0, 2 * H, 0)),
      paint,
    ),
  ];
  const front = (y: number) => edgeMatrix(b, 'front', W, D, y);
  out.push(
    piece(
      { kind: 'balcony', width: 3, depth: 1.2, railing: 'metal' },
      front(H).multiply(onWallFace(2, 0, 3)),
    ),
  );
  for (const y of [0, H]) {
    for (const x of [1, 5]) {
      out.push(
        piece(
          { kind: 'awning', width: 1.5, depth: 0.5 },
          front(y).multiply(onWallFace(x - 0.25, 2.2, 1.5)),
        ),
      );
    }
  }
  return out;
}

/** A bazaar shop: a shopfront with a half-open rolling shutter, a chhajja, a tin lean-to. */
function shop(at: readonly [number, number, number], kit: KitDef): PlacedPiece[] {
  const W = 5;
  const D = 4;
  const H = kit.dims.storeyM;
  const t = kit.dims.wallM;
  const b = translate(at[0], at[1], at[2]);
  const paint: Paint = { color: kit.palette.mint ?? '#9cc3a8', peel: 0.5, inside: '#d8d2c4' };
  const front = edgeMatrix(b, 'front', W, D, 0);
  return [
    ...storeyWalls(
      b,
      W,
      D,
      {
        y: 0,
        plinth: true,
        openings: {
          front: [{ kind: 'shopfront', x: 1, width: 3 }],
          back: [{ kind: 'door', x: 2, width: 1 }],
          right: [{ kind: 'window', x: 1.5, width: 1, bars: true, shutters: 'closed' }],
          left: [{ kind: 'window', x: 1.5, width: 1, bars: true, glass: false }],
        },
      },
      paint,
    ),
    piece(
      { kind: 'shutter', width: 3, height: kit.dims.shopfront.height, open: 0.5 },
      front.clone().multiply(translate(1, 0, -t / 2)),
    ),
    piece(
      { kind: 'awning', width: 3.6, depth: 0.7 },
      front.clone().multiply(onWallFace(0.7, 2.8, 3.6)),
    ),
    // Falling to the front: the lean-to turned half round over the footprint.
    piece(
      { kind: 'roof', style: 'tin', shape: 'lean-to', width: W, depth: D },
      b
        .clone()
        .multiply(translate(W, H, D))
        .multiply(turn(Math.PI)),
      paint,
    ),
  ];
}

/** A tin-roofed brick shack with a door and a barred window. */
function shack(at: readonly [number, number, number]): PlacedPiece[] {
  const W = 4;
  const D = 3;
  const wall = 0.115;
  const H = 2.4;
  const b = translate(at[0], at[1], at[2]);
  const paint: Paint = { color: '#d8d2c4', peel: 0.9 };
  return [
    ...storeyWalls(
      b,
      W,
      D,
      {
        y: 0,
        height: H,
        thickness: wall,
        outside: 'masonry',
        inside: 'masonry',
        openings: {
          front: [
            { kind: 'door', x: 0.6, width: 0.9, height: 2 },
            { kind: 'window', x: 2.3, width: 0.9, bars: true, glass: false },
          ],
          right: [{ kind: 'window', x: 1, width: 0.8, height: 0.8, sill: 1.2, shutters: 'closed' }],
        },
      },
      paint,
    ),
    piece(
      { kind: 'roof', style: 'tin', width: W, depth: D, infill: 'tin', wall },
      b.clone().multiply(translate(0, H, 0)),
    ),
  ];
}

/** Places a row of catalogue specs left to right from `start`, each facing +z. */
function row(
  start: readonly [number, number, number],
  specs: readonly KitPieceSpec[],
  kit: KitDef,
): PlacedPiece[] {
  const colors = Object.values(kit.palette);
  const peels = [0.15, 0.45, 0.75];
  let x = start[0];
  return specs.map((spec, i) => {
    const paint: Paint = { color: colors[i % colors.length] ?? '#ffffff', peel: peels[i % 3] ?? 0 };
    let matrix: Matrix4;
    let width: number;
    let gap = 1.5;
    switch (spec.kind) {
      case 'wall':
      case 'shutter':
        // Their outside is −z: turned half round, the wall's x runs right to left.
        width = spec.width;
        matrix = translate(x + width, 0, start[2]).multiply(turn(Math.PI));
        break;
      case 'roof': {
        width = spec.width;
        const o = spec.overhang ?? kit.dims.roof.overhangM;
        x += o;
        gap += o;
        matrix = translate(x + width, 0, start[2] + spec.depth).multiply(turn(Math.PI));
        break;
      }
      case 'pillar':
        width = spec.size ?? kit.dims.pillar.sizeM;
        matrix = translate(x + width / 2, 0, start[2]);
        break;
      case 'slab':
        width = spec.width;
        matrix = translate(x, 0.5, start[2]);
        break;
      case 'balcony':
      case 'awning':
        width = spec.width;
        matrix = translate(x, 1.2, start[2]);
        break;
      default:
        width = spec.width;
        matrix = translate(x, 0, start[2]);
    }
    x += width + gap;
    return { piece: buildKitPiece(spec), matrix, paint, groundY: 0 };
  });
}

/** Every placed piece of the showcase, from the level's markers. */
export function kitShowcase(markers: Markers, kit: KitDef = KIT): PlacedPiece[] {
  const m = (name: string): readonly [number, number, number] => markers[name] ?? [0, 0, 0];
  const specs = Object.values(kit.catalogue);
  return [
    ...house(m('house'), kit),
    ...shop(m('shop'), kit),
    ...shack(m('shack')),
    ...row(
      m('walls'),
      specs.filter((s) => s.kind === 'wall'),
      kit,
    ),
    ...row(
      m('roofs'),
      specs.filter((s) => s.kind === 'roof'),
      kit,
    ),
    ...row(
      m('pieces'),
      specs.filter((s) => s.kind !== 'wall' && s.kind !== 'roof'),
      kit,
    ),
  ];
}
