import { KIT } from '../buildings/kit';
import type { PoiPrefab } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * Kalaghat bazaar and its chowk (P10.6; GDD §4 Night 1, §6.2, §13): the first town space. The
 * chowk is the open square at the valley's origin (the `?spawn=bazaar` point) where the highway
 * comes in from the bus stand and the relay service road leaves for the ridge; the main street
 * runs north from it toward that road, brick-paved between two rows of narrow shop-houses in
 * peeling lime-wash and bare brick under slate and rusted tin, abandoned in a hurry one night in
 * 1986: shutters pulled down, upper windows shuttered, painted boards fading, calendars stopped
 * at August 1986. At the street's mouth the two shops that stayed open face the chowk: Mohan's
 * tea stall (the counter with a pressure stove and kettle behind a half-up shutter, benches inside
 * and under a tin awning on posts) and Bisht Radio Service (a workbench of opened sets, a shelf of
 * radios, one bare bulb still burning). On the chowk: the transformer on its double-pole frame
 * (Night 1's fuse puzzle: the LT fuse box at chest height faces the chowk), a hand-pump, a shut
 * paan kiosk, the town board, sacks and a bicycle.
 *
 * **Frame:** the POI isn't turned, so local = world: +x east, +z north, the pad's height 0. The
 * street runs along z; enterable buildings stand square (rooms are boxes). The perf route flies
 * straight from the bus stand to the chowk and on to the service road's start (10, 60): nothing
 * stands within 1.9 m of that line. The pads of the talkies (−60, 30), the post office (70, 40)
 * and the bus stand (40, −60) stay clear for their own prefabs. Prices are written `1/-` (the ₹
 * sign is from 2010).
 */

type V3 = [number, number, number];

/**
 * A lot: a building's yaw and its footprint's (0, 0) corner. Fronts face +z at yaw 0, +x at 90,
 * −x at −90 and −z at 180.
 */
type Lot = { readonly yaw: 0 | 90 | -90 | 180; readonly x: number; readonly z: number };

/** The lot whose footprint `[w, d]` covers the box from (x0, z0), its front facing `yaw`. */
function lot(yaw: Lot['yaw'], x0: number, z0: number, w: number, d: number): Lot {
  switch (yaw) {
    case 0:
      return { yaw, x: x0, z: z0 };
    case 90:
      return { yaw, x: x0, z: z0 + w };
    case -90:
      return { yaw, x: x0 + d, z: z0 };
    case 180:
      return { yaw, x: x0 + w, z: z0 + d };
  }
}

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;

/** A point in a frame at (x, z) turned by `yawDeg`, from its own (lx, y, lz), in POI space. */
function turned(x: number, z: number, yawDeg: number, lx: number, y: number, lz: number): V3 {
  const a = (yawDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [r4(x + lx * c + lz * s), y, r4(z - lx * s + lz * c)];
}

/** A point in a building's own frame (x along its width, z toward its front) in POI space. */
const inLot = (l: Lot, bx: number, y: number, bz: number): V3 => turned(l.x, l.z, l.yaw, bx, y, bz);

const corner = (l: Lot): V3 => [l.x, 0, l.z];

const window = (x: number, extra: Record<string, unknown> = {}) => ({
  kind: 'window' as const,
  x,
  width: 1,
  ...extra,
});
const shut = (x: number, extra: Record<string, unknown> = {}) =>
  window(x, { shutters: 'closed', ...extra });
/** A full-height window onto a balcony, its leaves shut. */
const balconyDoor = (x: number, width = 1) =>
  window(x, { width, sill: 0, height: 2.1, shutters: 'closed' });

// ── Lots ─────────────────────────────────────────────────────────────────────────────────────
// The chowk's north side: the two shops at the street's mouth, fronts to the chowk (z = 11).
const TEA = lot(180, -6.4, 11, 6, 5);
const RADIO = lot(180, 9.6, 11, 5, 6);
// The west row, fronts east onto the street (x ≈ −0.4), walls touching outside face to face.
const CLOTH = lot(90, -6.4, 16.23, 5, 6);
const KIRANA = lot(90, -6.2, 21.46, 4, 6);
const CHEMIST = lot(90, -6.6, 25.69, 5, 6);
// The east row, fronts west (x ≈ 9.5); an alley between the tailor and the hardware store.
const SWEETS = lot(-90, 9.8, 17.23, 5, 6);
const TAILOR = lot(-90, 9.5, 22.46, 4, 5);
const HARDWARE = lot(-90, 9.9, 28, 6, 6);

/** P17.6: the half-decorated mandap's middle, behind the east row (through the alley). */
const MANDAP = { x: 18.5, z: 27.2 } as const;

/** The transformer's frame: on the chowk's south side, its fuse box turned to the chowk. */
const TX = { x: -5, z: -9, yaw: 29 } as const;
const inTx = (lx: number, y: number, lz: number): V3 => turned(TX.x, TX.z, TX.yaw, lx, y, lz);
/** The paan kiosk's frame (its centre), facing the chowk. */
const KIOSK = { x: 10.5, z: -8.5, yaw: -45 } as const;
const inKiosk = (lx: number, y: number, lz: number): V3 =>
  turned(KIOSK.x, KIOSK.z, KIOSK.yaw, lx, y, lz);

/** Shop platforms (otla): a concrete step before a shell's shutters. */
const otla = (id: string, x0: number, z0: number, w: number, d: number) => ({
  id,
  spec: { kind: 'slab' as const, width: w, depth: d, thickness: 0.2, outdoor: true },
  position: [x0, 0.16, z0] as V3,
});

/** A wooden post of the tea stall's awning. */
const post = (id: string, x: number) => ({
  id,
  spec: { kind: 'pillar' as const, height: 2.45, size: 0.12, slot: 'wood' as const },
  position: [x, 0, 8.75] as V3,
});

/** A shop's painted tin board: the name big, then the English, then what it sells. */
const board = (
  id: string,
  position: V3,
  yawDeg: number,
  sizeM: [number, number],
  paint: string,
  lines: readonly (readonly [string, number])[],
  art?: 'tea' | 'lamp' | 'sun',
) => ({
  id,
  kind: 'board' as const,
  position,
  yawDeg,
  sizeM,
  paint,
  lines: lines.map(([text, size]) => ({ text, size })),
  ...(art ? { art } : {}),
});

export const BAZAAR_PREFAB: PoiPrefab = PoiPrefabSchema.parse({
  id: 'prefab:bazaar',
  poi: 'poi:bazaar',
  buildings: [
    {
      // Mohan's tea stall: open at the front behind a half-up shutter, a side door on the street.
      id: 'tea-stall',
      position: corner(TEA),
      yawDeg: TEA.yaw,
      footprint: [6, 5],
      storeys: [
        {
          height: 3.6,
          enterable: true,
          reverb: 'room',
          openings: {
            // x from the west end: the counter's opening (duck under the shutter), a hatch.
            front: [
              { kind: 'shopfront', x: 0.5, width: 3.4, rolling: 0.55 },
              window(4.4, { bars: true, shutters: 'open', glass: false }),
            ],
            // The street side (x from the front).
            left: [
              {
                kind: 'door',
                x: 0.7,
                width: 0.9,
                door: { id: 'tea-stall', state: 'open', hinge: 'right' },
              },
              window(2.6, { bars: true, shutters: 'closed' }),
            ],
            right: [window(2, { bars: true, shutters: 'closed' })],
          },
        },
      ],
      roof: { style: 'tin', shape: 'lean-to', eaves: 'front', pitchDeg: 10 },
      paint: { color: KIT.palette.skyBlue, peel: 0.45, inside: '#c9bf9f' },
    },
    {
      // Bisht Radio Service: the shop below, the Bishts' rooms above (shut).
      id: 'radio-shop',
      position: corner(RADIO),
      yawDeg: RADIO.yaw,
      footprint: [5, 6],
      storeys: [
        {
          height: 3.4,
          enterable: true,
          reverb: 'room',
          // Rendered to the ground, no stone band: the lit shop's bulb leaked a line along a
          // plinth's ledge outside (lamp shadows store back faces: the band's outer face lies
          // past the ledge; P10.8).
          plinth: false,
          openings: {
            // x from the street end.
            front: [
              { kind: 'shopfront', x: 0.35, width: 2.9, rolling: 0.5 },
              {
                kind: 'door',
                x: 3.65,
                width: 0.9,
                door: { id: 'radio-shop', state: 'closed', hinge: 'left', creak: 0.6 },
              },
            ],
            left: [window(3, { bars: true, shutters: 'closed' })],
          },
        },
        {
          height: 3,
          openings: {
            front: [shut(0.5, { awning: true }), balconyDoor(2), shut(3.5, { awning: true })],
            right: [shut(0.6)],
            left: [shut(2.5)],
            back: [shut(2)],
          },
        },
      ],
      roof: { style: 'slate' },
      paint: { color: KIT.palette.ochre, peel: 0.35, inside: '#d6d0bd' },
      balconies: [{ storey: 1, edge: 'front', x: 1.6, width: 1.8, depth: 0.8, railing: 'metal' }],
    },
    {
      // Pandey Cloth House: two storeys, a wooden balcony, slate.
      id: 'cloth',
      position: corner(CLOTH),
      yawDeg: CLOTH.yaw,
      footprint: [5, 6],
      storeys: [
        {
          height: 3.4,
          openings: {
            front: [{ kind: 'shopfront', x: 0.5, width: 3.8, rolling: 0 }],
            back: [shut(2)],
          },
        },
        {
          height: 3,
          openings: {
            front: [balconyDoor(0.8), balconyDoor(3.2)],
            back: [shut(1), shut(3)],
          },
        },
      ],
      roof: { style: 'slate' },
      paint: { color: KIT.palette.fadedGreen, peel: 0.3 },
      balconies: [{ storey: 1, edge: 'front', x: 0.3, width: 4.4, depth: 1, railing: 'wood' }],
    },
    {
      // Pant Kirana Bhandar (whose calendars hang in the dhaba): one storey under tin.
      id: 'kirana',
      position: corner(KIRANA),
      yawDeg: KIRANA.yaw,
      footprint: [4, 6],
      storeys: [
        {
          height: 3.6,
          openings: {
            front: [{ kind: 'shopfront', x: 0.4, width: 3.2, rolling: 0 }],
            back: [shut(1.5, { bars: true })],
          },
        },
      ],
      roof: { style: 'tin', shape: 'gable' },
      paint: { color: KIT.palette.pink, peel: 0.55 },
    },
    {
      // Kumaon Medical Hall: two storeys, flat RCC roof, barred windows above.
      id: 'chemist',
      position: corner(CHEMIST),
      yawDeg: CHEMIST.yaw,
      footprint: [5, 6],
      storeys: [
        {
          height: 3.4,
          openings: {
            front: [
              { kind: 'shopfront', x: 0.3, width: 2.7, rolling: 0 },
              { kind: 'door', x: 3.45, width: 1, door: { state: 'locked', hinge: 'right' } },
            ],
            right: [shut(2.5, { bars: true })],
          },
        },
        {
          height: 3,
          openings: {
            front: [
              shut(0.7, { bars: true, awning: true }),
              shut(3.2, { bars: true, awning: true }),
            ],
            right: [shut(2.5)],
            back: [shut(2)],
          },
        },
      ],
      roof: { style: 'rcc', parapet: 0.7 },
      paint: { color: KIT.palette.white, peel: 0.25 },
    },
    {
      // Tiwari Mishthan Bhandar: two storeys, a metal balcony, tin gable.
      id: 'sweets',
      position: corner(SWEETS),
      yawDeg: SWEETS.yaw,
      footprint: [5, 6],
      storeys: [
        {
          height: 3.4,
          openings: {
            front: [{ kind: 'shopfront', x: 0.6, width: 3.6, rolling: 0 }],
          },
        },
        {
          height: 3,
          openings: {
            front: [balconyDoor(0.7), shut(3, { awning: true })],
            back: [shut(2)],
          },
        },
      ],
      roof: { style: 'tin', shape: 'gable' },
      paint: { color: '#d6c98e', peel: 0.45 },
      balconies: [{ storey: 1, edge: 'front', x: 0.3, width: 1.8, depth: 0.8, railing: 'metal' }],
    },
    {
      // New Fashion Tailors: one storey under a tin lean-to.
      id: 'tailor',
      position: corner(TAILOR),
      yawDeg: TAILOR.yaw,
      footprint: [4, 5],
      storeys: [
        {
          height: 3.6,
          openings: {
            front: [{ kind: 'shopfront', x: 0.5, width: 3, rolling: 0 }],
            // The alley side.
            left: [shut(2, { bars: true })],
          },
        },
      ],
      roof: { style: 'tin', shape: 'lean-to', eaves: 'front' },
      paint: { color: KIT.palette.mint, peel: 0.55 },
    },
    {
      // Pahad Hardware Store: plastered below, the upper storey never plastered (bare brick).
      id: 'hardware',
      position: corner(HARDWARE),
      yawDeg: HARDWARE.yaw,
      footprint: [6, 6],
      storeys: [
        {
          height: 3.4,
          openings: {
            front: [
              { kind: 'shopfront', x: 0.3, width: 2.6, rolling: 0 },
              { kind: 'shopfront', x: 3.1, width: 2.6, rolling: 0 },
            ],
            left: [shut(3, { bars: true })],
          },
        },
        {
          height: 3,
          outside: 'masonry',
          openings: {
            front: [shut(0.6), shut(2.5), shut(4.4)],
            left: [shut(3)],
            right: [shut(3)],
          },
        },
      ],
      roof: { style: 'rcc', parapet: 0.5 },
      paint: { color: '#b9b4a6', peel: 0.35 },
    },
    {
      // A paan kiosk (gumti): a tin box on the chowk, its hatch shut and padlocked.
      id: 'kiosk',
      position: inKiosk(-1, 0, -0.5),
      yawDeg: KIOSK.yaw,
      footprint: [2, 1],
      storeys: [
        {
          height: 2.1,
          thickness: 0.05,
          plinth: false,
          outside: 'tin',
          inside: 'tin',
          openings: {
            front: [
              window(0.3, {
                width: 1.4,
                sill: 0.75,
                height: 0.85,
                shutters: 'closed',
                glass: false,
              }),
            ],
          },
        },
      ],
      roof: { style: 'tin', shape: 'lean-to', eaves: 'front', overhangM: 0.3, infill: 'tin' },
      paint: { color: '#6f7d6a', peel: 0 },
    },
  ],
  pieces: [
    // The street: stone flags (patal) from the street's mouth up between the shops.
    {
      id: 'street',
      spec: {
        kind: 'slab',
        width: 7.1,
        depth: 23.2,
        thickness: 0.1,
        top: 'slate',
        outdoor: true,
      },
      position: [1.1, 0.04, 11],
    },
    // The tea stall's tin awning on three wooden posts, low edge to the chowk, over a concrete
    // apron.
    {
      id: 'tea-apron',
      spec: { kind: 'slab', width: 6.4, depth: 2.3, thickness: 0.2, outdoor: true },
      position: [-6.6, 0.05, 8.585],
    },
    {
      id: 'tea-awning',
      spec: {
        kind: 'roof',
        style: 'tin',
        shape: 'lean-to',
        width: 6.4,
        depth: 2.13,
        pitchDeg: 10,
        overhang: 0.12,
        infill: 'none',
      },
      position: [-6.6, 2.45, 8.75],
    },
    post('tea-post-west', -6.25),
    post('tea-post-mid', -3.4),
    post('tea-post-east', -0.6),
    // Platforms before the shells' shutters.
    otla('otla-cloth', -0.285, 16.6, 1.1, 4.3),
    otla('otla-kirana', -0.085, 21.7, 1.1, 3.5),
    otla('otla-chemist', -0.485, 25.9, 1.1, 4.6),
    otla('otla-sweets', 8.585, 17.5, 1.1, 4.5),
    otla('otla-tailor', 8.285, 22.7, 1.1, 3.5),
    otla('otla-hardware', 8.685, 28.2, 1.1, 5.6),
    // The town board's two posts on the chowk's west side.
    {
      id: 'board-post-south',
      spec: { kind: 'pillar', height: 2.7, size: 0.1, slot: 'metal' },
      position: [-11, 0, 1.1],
    },
    {
      id: 'board-post-north',
      spec: { kind: 'pillar', height: 2.7, size: 0.1, slot: 'metal' },
      position: [-11, 0, 3.1],
    },
    // P17.6: behind the east row, through the alley, the half-decorated mandap (GDD §10): four
    // bamboo posts for a wedding after Shravan, marigolds strung on two sides only (tale 15).
    ...(
      [
        [MANDAP.x - 1.2, MANDAP.z - 1.2],
        [MANDAP.x + 1.2, MANDAP.z - 1.2],
        [MANDAP.x - 1.2, MANDAP.z + 1.2],
        [MANDAP.x + 1.2, MANDAP.z + 1.2],
      ] as const
    ).map(([x, z], i) => ({
      id: `mandap-post-${i + 1}`,
      spec: { kind: 'pillar' as const, height: 2.4, size: 0.08, slot: 'wood' as const },
      position: [x, 0, z] as V3,
    })),
    // Its marigold strings on the front and one side (the others still bare): thin strips in the
    // paint slot the shops already draw (a garland prop would be a draw of its own in every pass).
    ...(
      [
        ['mandap-marigolds-front', MANDAP.x, MANDAP.z - 1.2, 0],
        ['mandap-marigolds-side', MANDAP.x - 1.2, MANDAP.z, 90],
      ] as const
    ).map(([id, x, z, yawDeg]) => ({
      id,
      spec: {
        kind: 'wall' as const,
        width: 2.3,
        height: 0.12,
        thickness: 0.06,
        plinth: false,
        outside: 'paint' as const,
        inside: 'paint' as const,
      },
      position: [x, 2.05, z] as V3,
      yawDeg,
      paint: { color: '#d9822b', peel: 0 },
    })),
  ],
  props: [
    // ── The mandap (P17.6): the bride's two-in-one on a stool, her wedding songs in it. ──
    { asset: 'mdl/bench-wood-01', position: [MANDAP.x + 0.6, 0, MANDAP.z + 0.5], yawDeg: 0 },
    {
      id: 'bride-two-in-one',
      asset: 'mdl/radio-transistor-01',
      position: [MANDAP.x + 0.6, 0.45, MANDAP.z + 0.5],
      yawDeg: -20,
      collider: 'none',
    },
    // ── The tea stall ──
    // The counter behind the half-up shutter (its painted front to the chowk): stove, kettle,
    // glasses, the lantern; a stool for Mohan.
    {
      id: 'tea-counter',
      asset: 'mdl/tea-counter-01',
      position: inLot(TEA, 3.9, 0.02, 4.25),
      yawDeg: 180,
    },
    {
      id: 'stove',
      asset: 'mdl/stove-pressure-01',
      position: inLot(TEA, 3.55, 0.92, 4.2),
      collider: 'none',
    },
    {
      id: 'kettle',
      asset: 'mdl/kettle-01',
      position: inLot(TEA, 3.55, 1.14, 4.2),
      yawDeg: 200,
      collider: 'none',
    },
    {
      asset: 'mdl/glass-tray-01',
      position: inLot(TEA, 4.15, 0.92, 4.35),
      yawDeg: 170,
      collider: 'none',
    },
    {
      id: 'lantern',
      asset: 'mdl/lantern-hurricane-01',
      position: inLot(TEA, 4.4, 0.92, 4.0),
      collider: 'none',
    },
    { asset: 'mdl/stool-wood-01', position: inLot(TEA, 3.7, 0.02, 3.4), yawDeg: 20 },
    // A rack on the back wall: spare glasses, a kettle, a stove.
    { asset: 'mdl/shelf-wood-01', position: inLot(TEA, 4.1, 0.02, 0.32), yawDeg: 180 },
    {
      asset: 'mdl/glass-tray-01',
      position: inLot(TEA, 4.3, 0.531, 0.3),
      yawDeg: 175,
      collider: 'none',
    },
    {
      asset: 'mdl/kettle-01',
      position: inLot(TEA, 3.8, 0.941, 0.3),
      yawDeg: 150,
      collider: 'none',
    },
    {
      asset: 'mdl/stove-pressure-01',
      position: inLot(TEA, 4.45, 0.941, 0.3),
      collider: 'none',
    },
    { asset: 'mdl/sacks-01', position: inLot(TEA, 5.2, 0.02, 1.2), yawDeg: 90 },
    // Benches and a table by the side door; Mohan's charpai in the back corner.
    { asset: 'mdl/table-wood-01', position: inLot(TEA, 1.45, 0.02, 2.6), yawDeg: 90 },
    { asset: 'mdl/bench-wood-01', position: inLot(TEA, 0.75, 0.02, 2.6), yawDeg: 90 },
    { asset: 'mdl/bench-wood-01', position: inLot(TEA, 2.15, 0.02, 2.6), yawDeg: 90 },
    {
      asset: 'mdl/glass-tray-01',
      position: inLot(TEA, 1.45, 0.77, 2.9),
      yawDeg: 40,
      collider: 'none',
    },
    { id: 'charpai', asset: 'mdl/charpai-01', position: inLot(TEA, 1.6, 0.02, 0.7) },
    // Under the awning: benches either side of the opening, stools.
    { asset: 'mdl/bench-wood-01', position: [-6.05, 0.05, 9.9], yawDeg: 90 },
    { asset: 'mdl/bench-wood-01', position: [-0.85, 0.05, 9.85], yawDeg: 92 },
    { asset: 'mdl/stool-wood-01', position: [-1.6, 0.05, 9.3], yawDeg: -15 },
    { asset: 'mdl/stool-wood-01', position: [-5.4, 0.05, 9.4], yawDeg: 30 },
    // ── The radio shop ──
    // The counter behind the shutter, a valve set on it; the workbench along the street wall.
    {
      id: 'radio-counter',
      asset: 'mdl/tea-counter-01',
      position: inLot(RADIO, 3.1, 0.02, 5.15),
      yawDeg: 180,
    },
    {
      asset: 'mdl/radio-valve-01',
      position: inLot(RADIO, 3.35, 0.92, 5.1),
      yawDeg: 165,
      collider: 'none',
    },
    {
      asset: 'mdl/radio-transistor-01',
      position: inLot(RADIO, 2.7, 0.92, 5.2),
      yawDeg: 200,
      collider: 'none',
    },
    {
      id: 'workbench',
      asset: 'mdl/table-wood-01',
      position: inLot(RADIO, 4.42, 0.02, 2.8),
      yawDeg: 90,
    },
    {
      id: 'bench-parts',
      asset: 'mdl/radio-parts-01',
      position: inLot(RADIO, 4.45, 0.77, 2.75),
      yawDeg: 90,
      collider: 'none',
    },
    { asset: 'mdl/stool-wood-01', position: inLot(RADIO, 3.75, 0.02, 2.7), yawDeg: 10 },
    // A shelf of sets on the back wall: valve sets below, transistors above.
    { asset: 'mdl/shelf-wood-01', position: inLot(RADIO, 1.5, 0.02, 0.32), yawDeg: 180 },
    { asset: 'mdl/shelf-wood-01', position: inLot(RADIO, 2.8, 0.02, 0.32), yawDeg: 180 },
    ...(
      [
        ['mdl/radio-valve-01', 1.5, 0.121, 0],
        ['mdl/radio-valve-01', 2.55, 0.121, 4],
        ['mdl/radio-valve-01', 3.05, 0.531, -5],
        ['mdl/radio-valve-01', 1.25, 0.531, 3],
        ['mdl/radio-transistor-01', 1.85, 0.531, -8],
        ['mdl/radio-transistor-01', 1.4, 0.941, 6],
        ['mdl/radio-transistor-01', 1.85, 0.941, -4],
        ['mdl/radio-transistor-01', 2.55, 0.941, 10],
        ['mdl/radio-transistor-01', 3.05, 0.941, -9],
        ['mdl/radio-transistor-01', 1.25, 1.351, -6],
        ['mdl/radio-transistor-01', 2.7, 1.351, 8],
        ['mdl/radio-valve-01', 2.2, 1.82, 2],
      ] as const
    ).map(([asset, bx, y, yaw]) => ({
      asset,
      position: inLot(RADIO, bx, y, 0.3),
      yawDeg: 180 + yaw,
      collider: 'none' as const,
    })),
    {
      id: 'almirah',
      asset: 'mdl/almirah-steel-01',
      position: inLot(RADIO, 0.385, 0.02, 3),
      yawDeg: -90,
    },
    // ── The street ──
    { asset: 'mdl/bicycle-01', position: [9.15, 0, 15.2], yawDeg: 4 },
    { asset: 'mdl/sacks-01', position: [0.45, 0.16, 23.3], yawDeg: 90 },
    { asset: 'mdl/bench-wood-01', position: [8.95, 0.16, 19.6], yawDeg: 90 },
    // ── The chowk ──
    {
      id: 'transformer',
      asset: 'mdl/transformer-01',
      position: [TX.x, 0, TX.z],
      yawDeg: TX.yaw,
      collider: 'none',
    },
    { asset: 'mdl/hand-pump-01', position: [-1.5, 0, -7.5], yawDeg: 160 },
    { asset: 'mdl/sacks-01', position: [-7.1, 0, 12.4], yawDeg: 85 },
    { asset: 'mdl/sacks-01', position: inKiosk(-1.7, 0, 0.4), yawDeg: KIOSK.yaw + 80 },
    { asset: 'mdl/stool-wood-01', position: inKiosk(0.3, 0, 1.2), yawDeg: 15 },
  ].map((p) => ({ ...p, interior: isInside(p.position) })),
  lights: [
    { id: 'radio-bulb', kind: 'bulb', position: inLot(RADIO, 2.9, 2.95, 2.9), flicker: 0.15 },
    { id: 'tea-lantern', kind: 'lantern', position: inLot(TEA, 4.4, 1.12, 4.0), flicker: 0.4 },
    // Dead since 1986: the tea stall's tube light, the radio shop's over its shutter.
    { id: 'tea-tube', kind: 'tube', position: inLot(TEA, 3, 3.3, 0.3), on: false },
    {
      id: 'radio-tube',
      kind: 'tube',
      position: inLot(RADIO, 2.5, 2.85, 6.25),
      on: false,
      interior: false,
    },
  ],
  markers: {
    // The chowk before the street's mouth, looking up the street.
    chowk: { position: [3, 0, 3], yawDeg: 180 },
    street: { position: [4.4, 0.04, 22], yawDeg: 180 },
    'tea-stall': { position: inLot(TEA, 2.8, 0.02, 3.6), yawDeg: 0 },
    'radio-shop': { position: inLot(RADIO, 2.2, 0.02, 3.2), yawDeg: 0 },
    // Before the fuse box, facing it.
    transformer: { position: inTx(1.3, 0, 1.15), yawDeg: TX.yaw },
    // P17.6: under the mandap, facing the stool.
    mandap: { position: [MANDAP.x, 0, MANDAP.z - 0.4], yawDeg: 180 },
  },
  hideSpots: [
    { id: 'charpai', kind: 'under-charpai', position: inLot(TEA, 1.6, 0.02, 0.7) },
    { id: 'almirah', kind: 'almirah', position: inLot(RADIO, 0.385, 0.02, 3), yawDeg: -90 },
  ],
  interactables: [
    { id: 'fuse-box', kind: 'fuse-box', position: inTx(1.3, 1.6, 0.33), yawDeg: TX.yaw },
    { id: 'workbench', kind: 'radio', position: inLot(RADIO, 4.45, 0.85, 2.75), yawDeg: 90 },
    // P16.7: the shop's two-in-one on the counter, Bisht's own cassette still in it (tale 10).
    { id: 'tape-deck', kind: 'tape-player', position: inLot(RADIO, 2.7, 1.02, 5.2) },
    { id: 'kettle', kind: 'kettle', position: inLot(TEA, 3.55, 1.25, 4.2) },
    // P17.6: the bride's wedding songs (tale 15), on the two-in-one at the mandap.
    { id: 'bride-tape', kind: 'tape-player', position: [MANDAP.x + 0.6, 0.6, MANDAP.z + 0.5] },
  ],
  // P16.3: fuse wire on Bisht's workbench, beside the opened sets (Night 1's transformer).
  items: [
    // P16.7: Bisht's register on his bench, the programme's handbill on his counter, the tea
    // stall's credit book on its counter.
    {
      id: 'bisht-register',
      document: 'doc:bisht-register',
      position: inLot(RADIO, 4.4, 0.77, 2.3),
      yawDeg: 95,
    },
    {
      id: 'aadhi-raat-handbill',
      document: 'doc:aadhi-raat-handbill',
      position: inLot(RADIO, 3.7, 0.92, 5.1),
      yawDeg: 170,
    },
    { id: 'tea-udhaar', document: 'doc:tea-udhaar', position: inLot(TEA, 3.1, 0.92, 4.25) },
    {
      id: 'fuse-wire',
      item: 'item:fuse-wire',
      position: inLot(RADIO, 4.4, 0.77, 3.25),
      yawDeg: 70,
    },
  ],
  colliders: [
    // The transformer's poles on their muffs, and the fuse box.
    { center: inTx(-1.3, 4.2, 0), half: [0.11, 4.2, 0.09], yawDeg: TX.yaw, surface: 'stone' },
    { center: inTx(1.3, 4.2, 0), half: [0.11, 4.2, 0.09], yawDeg: TX.yaw, surface: 'stone' },
    { center: inTx(-1.3, 0.15, 0), half: [0.21, 0.15, 0.19], yawDeg: TX.yaw, surface: 'stone' },
    { center: inTx(1.3, 0.15, 0), half: [0.21, 0.15, 0.19], yawDeg: TX.yaw, surface: 'stone' },
    { center: inTx(1.3, 1.62, 0.2), half: [0.3, 0.38, 0.13], yawDeg: TX.yaw, surface: 'tin' },
  ],
  decals: [
    // ── Shop boards ──
    board(
      'board-tea',
      [-3.4, 3.25, 10.885],
      180,
      [3.8, 0.62],
      '#244a6b',
      [
        ['मोहन टी स्टॉल', 0.5],
        ['चाय · बन मक्खन · ऑमलेट', 0.28],
      ],
      'tea',
    ),
    board('board-radio', [12.1, 3.0, 10.885], 180, [4.4, 0.52], '#1d3b2e', [
      ['बिष्ट रेडियो सर्विस', 0.48],
      ['BISHT RADIO SERVICE', 0.24],
      ['रेडियो · ट्रांजिस्टर · घड़ी मरम्मत', 0.24],
    ]),
    board('board-cloth', [-0.285, 3.0, 18.63], 90, [3.8, 0.5], '#5a1426', [
      ['पांडे वस्त्र भंडार', 0.5],
      ['PANDEY CLOTH HOUSE', 0.24],
      ['साड़ी · सूटिंग · शर्टिंग', 0.26],
    ]),
    board('board-kirana', [-0.085, 3.1, 23.46], 90, [3.4, 0.62], '#e3b81f', [
      ['पंत किराना भंडार', 0.5],
      ['PANT KIRANA BHANDAR', 0.22],
      ['आटा · दाल · चावल · तेल · मसाले', 0.28],
    ]),
    board('board-chemist', [-0.485, 3.0, 28.19], 90, [4.6, 0.5], '#e9e6dc', [
      ['कुमाऊँ मेडिकल हॉल', 0.5],
      ['KUMAON MEDICAL HALL', 0.24],
      ['अंग्रेज़ी दवाइयाँ · इंजेक्शन', 0.26],
    ]),
    board('board-sweets', [9.685, 3.0, 19.83], -90, [3.8, 0.5], '#b84a24', [
      ['तिवारी मिष्ठान्न भंडार', 0.5],
      ['बाल मिठाई · सिंगोड़ी · खोया', 0.28],
      ['TIWARI SWEETS', 0.22],
    ]),
    board('board-tailor', [9.385, 3.1, 24.46], -90, [3.3, 0.6], '#2d4a7a', [
      ['न्यू फ़ैशन टेलर्स', 0.5],
      ['NEW FASHION TAILORS', 0.22],
      ['पैंट · शर्ट · सफ़ारी सूट', 0.28],
    ]),
    board('board-hardware', [9.785, 3.03, 31], -90, [5.4, 0.55], '#33332f', [
      ['पहाड़ हार्डवेयर स्टोर', 0.5],
      ['PAHAD HARDWARE STORE', 0.22],
      ['सीमेंट · सरिया · पाइप · पेंट · टिन', 0.28],
    ]),
    board('board-kiosk', inKiosk(0, 1.875, 0.53), KIOSK.yaw, [1.6, 0.34], '#9e1c22', [
      ['पान भंडार', 0.62],
      ['बीड़ी · माचिस · टॉफ़ी', 0.38],
    ]),
    // The radio shop's tin advert for the station, on its street wall upstairs.
    board(
      'advert-jan-vani',
      [9.485, 4.75, 13.3],
      -90,
      [2.6, 1.3],
      '#7d1d1d',
      [
        ['जन वाणी सुनिए', 0.42],
        ['हर शाम 7 बजे', 0.26],
        ['JAN VANI · 1440 kHz', 0.2],
      ],
      'lamp',
    ),
    // The town board on its posts, the fuse box's danger plate.
    board('board-town', [-10.94, 2.05, 2.1], 90, [2.3, 1.0], '#1f4a6b', [
      ['नगर पंचायत कालाघाट', 0.34],
      ['स्वच्छ कालाघाट · सुंदर कालाघाट', 0.24],
      ['TOWN PANCHAYAT KALAGHAT', 0.16],
    ]),
    board('danger-plate', inTx(1.3, 1.66, 0.33), TX.yaw, [0.34, 0.24], '#e8e4d8', [
      ['खतरा', 0.5],
      ['DANGER 440 V', 0.3],
    ]),
    // ── 1986 film posters from the Rajmahal Talkies ──
    {
      id: 'poster-musafir',
      kind: 'poster',
      position: [9.485, 1.6, 12.3],
      yawDeg: -90,
      sizeM: [0.7, 1],
      paint: '#1d2a4a',
      art: 'moon',
      lines: [
        { text: 'रात का मुसाफ़िर', size: 0.42 },
        { text: 'RAAT KA MUSAFIR', size: 0.16 },
        { text: 'राजमहल टॉकीज़ · रोज़ 3 शो', size: 0.16 },
      ],
    },
    {
      id: 'poster-sooraj',
      kind: 'poster',
      position: [9.485, 1.55, 13.25],
      yawDeg: -90,
      sizeM: [0.7, 1],
      paint: '#4a2410',
      art: 'sun',
      lines: [
        { text: 'काला सूरज', size: 0.42 },
        { text: 'KAALA SOORAJ', size: 0.16 },
        { text: 'राजमहल टॉकीज़ · 15 अगस्त से', size: 0.16 },
      ],
    },
    {
      id: 'poster-phool',
      kind: 'poster',
      position: [-6.515, 1.5, 12],
      yawDeg: -90,
      sizeM: [0.6, 0.85],
      paint: '#5a1426',
      art: 'rose',
      lines: [
        { text: 'दो फूल', size: 0.45 },
        { text: 'DO PHOOL', size: 0.2 },
      ],
    },
    // ── Inside ──
    {
      id: 'menu-tea',
      kind: 'board',
      position: inLot(TEA, 2.2, 2.3, 0.115),
      sizeM: [1.1, 0.7],
      yawDeg: 180,
      paint: '#2a3a30',
      lines: [
        { text: 'चाय 1/-', size: 0.3 },
        { text: 'बन मक्खन 2/-', size: 0.26 },
        { text: 'ऑमलेट 3/-', size: 0.26 },
      ],
      interior: true,
    },
    {
      id: 'calendar-tea',
      kind: 'calendar',
      position: inLot(TEA, 0.9, 1.75, 0.115),
      yawDeg: 180,
      sizeM: [0.4, 0.6],
      paint: '#2d5f7a',
      art: 'lotus',
      month: '1986-08',
      lines: [{ text: 'पंत किराना भंडार · कालाघाट', size: 0.9 }],
      interior: true,
    },
    {
      id: 'sign-credit',
      kind: 'board',
      position: inLot(RADIO, 2.15, 2.35, 0.115),
      yawDeg: 180,
      sizeM: [1.0, 0.36],
      paint: '#e9e2c8',
      lines: [
        { text: 'आज नकद कल उधार', size: 0.6 },
        { text: 'कृपया उधार न माँगें', size: 0.4 },
      ],
      interior: true,
    },
    {
      id: 'calendar-radio',
      kind: 'calendar',
      position: inLot(RADIO, 0.115, 1.75, 4.6),
      yawDeg: -90,
      sizeM: [0.4, 0.6],
      paint: '#6b2a5c',
      art: 'sun',
      month: '1986-08',
      lines: [{ text: 'कुमाऊँ मेडिकल हॉल · कालाघाट', size: 0.9 }],
      interior: true,
    },
  ],
});

/** Whether a POI point is inside the tea stall or the radio shop (interior props). */
function isInside(p: readonly number[]): boolean {
  const x = p[0] ?? 0;
  const z = p[2] ?? 0;
  const within = (l: Lot, w: number, d: number) => {
    const a = inLot(l, 0, 0, 0);
    const b = inLot(l, w, 0, d);
    return (
      x > Math.min(a[0], b[0]) &&
      x < Math.max(a[0], b[0]) &&
      z > Math.min(a[2], b[2]) &&
      z < Math.max(a[2], b[2])
    );
  };
  return within(TEA, 6, 5) || within(RADIO, 5, 6);
}
