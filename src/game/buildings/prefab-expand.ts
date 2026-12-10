import { KIT } from '@content/buildings/kit';
import type { KitDef } from '@content/schemas/kit.schema';
import type {
  PoiPrefab,
  PrefabBuilding,
  PrefabDecalSpec,
  PrefabEdge,
  PrefabOpening,
  PrefabStorey,
} from '@content/schemas/prefab.schema';
import {
  ceilingHeight,
  doorLocalId,
  edgeLength,
  entityId,
  openingSpan,
  PREFAB_DEFAULTS,
  PREFAB_EDGES,
  roofShape,
  roomLocalId,
  stairsRise,
  storeyHeight,
} from '@content/schemas/prefab.schema';
import { DEFAULT_SURFACE } from '@content/world/surfaces';
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { onWallFace } from './kit';
import type { Paint } from './kit-batcher';
import type { PlacedCollider } from './kit-colliders';
import type { KitOpening, KitPieceSpec, KitSlot, V3 } from './kit-types';

/**
 * A POI prefab expanded (P10.2, ARCHITECTURE §10.4): buildings (footprint and storeys) become kit
 * piece jobs, as `kit-showcase.ts` assembles them by hand (back and front walls run past the
 * corners, the sides fit between; a floor slab per storey, the roof on the top one), and every
 * other thing in the prefab comes out in world space with its EntityId. Pure and cheap: no piece
 * is built here (`prefab-builder.ts` builds and batches the jobs, a few per frame slice).
 */

/** Where a POI stands: its pad's origin and its yaw (degrees about +y). */
export type PoiOrigin = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yawDeg: number;
};

/** One kit piece to build and batch, in world space. */
export type PieceJob = {
  readonly spec: KitPieceSpec;
  readonly matrix: Matrix4;
  readonly paint?: Paint;
  /** The ground it weathers up from (world y). */
  readonly groundY: number;
  /** `interior`: partitions and indoor pieces (drawn near only, P10.3; dry). */
  readonly layer: 'shell' | 'interior';
  /** Where it comes from, for errors: `house/1/front`. */
  readonly label: string;
};

/** An enterable storey: an axis-aligned box from the floor to the ceiling, inside the walls. */
export type PrefabRoom = {
  readonly id: string;
  readonly building: string;
  readonly min: V3;
  readonly max: V3;
  readonly reverb: string;
  /** Its outside walls' openings (doors, windows, shopfronts), world space. */
  readonly portals: readonly KitOpening[];
};

/**
 * A door for P10.4 to hang a leaf in (`doorLeafGeometry(width, height)`): the leaf's frame is
 * translate(`hinge`) × rotateY(`yawRad`), the closed leaf running along its +x from the hinge.
 * With the hinge on the right (as seen from outside) the leaf's −z face looks out (`outward`);
 * on the left the frame is turned half round, so it looks in: mirror the leaf there.
 */
export type PrefabDoor = {
  readonly id: string;
  /** Bottom of the hinge line, on the wall's centre plane. */
  readonly hinge: V3;
  readonly yawRad: number;
  readonly side: 'left' | 'right';
  /** The leaf: the opening less its frame. */
  readonly width: number;
  readonly height: number;
  readonly state: 'closed' | 'open' | 'locked';
  /** The wall's outside normal (a partition's −z side). */
  readonly outward: V3;
  /** The rooms it opens into (none outside an enterable storey). */
  readonly rooms: readonly string[];
  /** Its creak chance as it opens, if the prefab sets one (else the doors' tuning). */
  readonly creak?: number;
};

export type PrefabProp = {
  /** EntityId when the prefab gave the prop an id. */
  readonly id?: string;
  readonly asset: string;
  /** Model frame → world, scale included. */
  readonly matrix: Matrix4;
  readonly interior: boolean;
  readonly collider: 'box' | 'none';
};

export type PrefabLight = {
  readonly id: string;
  readonly kind: PoiPrefab['lights'][number]['kind'];
  readonly position: V3;
  readonly color?: string;
  readonly intensity?: number;
  readonly rangeM?: number;
  readonly flicker?: number;
  readonly on: boolean;
  readonly interior: boolean;
  /** Its light under a shut door (P18.7), in world space; `door` is the door's EntityId. */
  readonly leak?: {
    readonly door: string;
    readonly position: V3;
    readonly yawRad: number;
    readonly sizeM: readonly [number, number];
  };
};

/** A point with a heading (markers, hide spots, interactables). */
export type PrefabSpot<K extends string = string> = {
  readonly id: string;
  readonly kind: K;
  readonly position: V3;
  readonly yawDeg: number;
};

/**
 * An item to pick up (P11.3): a spot whose `kind` is its item (or, P11.6, a paper's document id
 * `doc:<slug>`), with how many and its charges.
 */
export type PrefabItem = PrefabSpot<`item:${string}` | `doc:${string}`> & {
  readonly count: number;
  readonly charges?: number;
};

/** A container (P11.10): a spot, what's in it, the key that unlocks it (if locked). */
export type PrefabContainer = PrefabSpot<'container'> & {
  readonly items: readonly {
    readonly item: `item:${string}`;
    readonly count: number;
    readonly charges?: number;
  }[];
  readonly key?: `item:${string}`;
};

/**
 * A painted decal (P10.6) in world space: `position` on its wall's face at its centre, looking
 * along +z turned by `yawRad`. `key` names its atlas cell: the EntityId (`<poi>/decal:<id>`), or
 * `<poi>/decal:#<index>` for one without an id.
 */
export type PrefabDecal = Omit<PrefabDecalSpec, 'id' | 'position' | 'yawDeg'> & {
  readonly key: string;
  readonly id?: string;
  readonly position: V3;
  readonly yawRad: number;
};

/** A decal's atlas key: its EntityId, or `<poi>/decal:#<index>` for one without an id. */
export const decalKey = (poi: string, id: string | undefined, index: number): string =>
  entityId(poi, 'decal', id ?? `#${index}`);

/** A turned box (triggers, audio zones). */
export type PrefabVolume = {
  readonly id: string;
  readonly center: V3;
  readonly half: V3;
  readonly yawDeg: number;
  readonly sound?: string;
};

export type PrefabExpansion = {
  readonly poi: string;
  readonly jobs: readonly PieceJob[];
  readonly rooms: readonly PrefabRoom[];
  readonly doors: readonly PrefabDoor[];
  readonly props: readonly PrefabProp[];
  /** Props' boxes and the prefab's extra boxes (the pieces' own come from building them). */
  readonly colliders: readonly PlacedCollider[];
  readonly lights: readonly PrefabLight[];
  /** By name; `id` is the EntityId (`<poi>/marker:<name>`), `kind` the name. */
  readonly markers: Readonly<Record<string, PrefabSpot>>;
  readonly hideSpots: readonly PrefabSpot<PoiPrefab['hideSpots'][number]['kind']>[];
  readonly interactables: readonly PrefabSpot[];
  /** Pickups (P11.3): `id` `<poi>/item:<id>`, `kind` the item (`item:<slug>`). */
  readonly items: readonly PrefabItem[];
  /** Containers (P11.10): `id` `<poi>/container:<id>`, `kind` `container`. */
  readonly containers: readonly PrefabContainer[];
  readonly triggers: readonly PrefabVolume[];
  readonly audioZones: readonly PrefabVolume[];
  readonly decals: readonly PrefabDecal[];
};

const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);

const translate = (x: number, y: number, z: number): Matrix4 =>
  new Matrix4().makeTranslation(x, y, z);
const turn = (yawRad: number): Matrix4 => new Matrix4().makeRotationY(yawRad);
const v3 = (v: Vector3): V3 => [v.x, v.y, v.z];

/** Footprint edges, walked with the outside on the left: [start x, z, end x, z]. */
const EDGE_LINE: Readonly<
  Record<PrefabEdge, (w: number, d: number) => readonly [number, number, number, number]>
> = {
  back: (w) => [0, 0, w, 0],
  right: (w, d) => [w, 0, w, d],
  front: (w, d) => [w, d, 0, d],
  left: (_, d) => [0, d, 0, 0],
};

/** The wall frame on a footprint edge at height y: x along the edge from its start, outside −z. */
function edgeMatrix(building: Matrix4, edge: PrefabEdge, w: number, d: number, y: number): Matrix4 {
  const [ax, az, bx, bz] = EDGE_LINE[edge](w, d);
  return building
    .clone()
    .multiply(translate(ax, y, az))
    .multiply(turn(Math.atan2(-(bz - az), bx - ax)));
}

/** A rigid matrix's turn about y (radians, −π … π). */
const yawOf = (m: Matrix4): number => Math.atan2(m.elements[8] ?? 0, m.elements[0] ?? 1);

const _p = new Vector3();
const _q = new Quaternion();

/** Expands a prefab at a world origin. Throws on an enterable building at a yaw off 90°. */
export function expandPrefab(
  prefab: PoiPrefab,
  origin: PoiOrigin,
  kit: KitDef = KIT,
): PrefabExpansion {
  const poi = prefab.poi;
  const O = translate(origin.x, origin.y, origin.z).multiply(turn(origin.yawDeg * DEG));
  const at = (p: readonly [number, number, number]): V3 =>
    v3(_p.set(p[0], p[1], p[2]).applyMatrix4(O));
  const jobs: PieceJob[] = [];
  const rooms: PrefabRoom[] = [];
  const doors: PrefabDoor[] = [];

  for (const b of prefab.buildings) {
    expandBuilding(b, prefab, origin, O, kit, jobs, rooms, doors);
  }

  for (const [i, p] of prefab.pieces.entries()) {
    jobs.push({
      spec: p.spec,
      matrix: O.clone()
        .multiply(translate(...p.position))
        .multiply(turn(p.yawDeg * DEG)),
      ...(p.paint ? { paint: p.paint } : {}),
      groundY: origin.y,
      layer: p.interior ? 'interior' : 'shell',
      label: `piece ${p.id ?? i}`,
    });
  }

  const colliders: PlacedCollider[] = [];
  const box = (
    center: V3,
    half: V3,
    yawDeg: number,
    surface: PlacedCollider['surface'],
  ): PlacedCollider => {
    _q.setFromAxisAngle(UP, (origin.yawDeg + yawDeg) * DEG);
    return { center: at(center), half, rotation: [_q.x, _q.y, _q.z, _q.w], surface };
  };

  const half = PREFAB_DEFAULTS.propBoxM / 2;
  const props = prefab.props.map((p): PrefabProp => {
    const local = translate(...p.position).multiply(turn(p.yawDeg * DEG));
    const matrix = O.clone()
      .multiply(local)
      .multiply(new Matrix4().makeScale(p.scale, p.scale, p.scale));
    if (p.collider === 'box') {
      const own = p.box ?? { center: [0, half, 0], half: [half, half, half] };
      // The box's centre in POI space: the prop's frame, scaled.
      _p.set(own.center[0], own.center[1], own.center[2])
        .multiplyScalar(p.scale)
        .applyMatrix4(local);
      const s = p.scale;
      colliders.push(
        box(
          [_p.x, _p.y, _p.z],
          [own.half[0] * s, own.half[1] * s, own.half[2] * s],
          p.yawDeg,
          DEFAULT_SURFACE,
        ),
      );
    }
    return {
      ...(p.id ? { id: entityId(poi, 'prop', p.id) } : {}),
      asset: p.asset,
      matrix,
      interior: p.interior,
      collider: p.collider,
    };
  });
  for (const c of prefab.colliders) colliders.push(box(c.center, c.half, c.yawDeg, c.surface));

  const spot = <K extends string>(
    kind: string,
    id: string,
    k: K,
    position: V3,
    yawDeg: number,
  ) => ({
    id: entityId(poi, kind, id),
    kind: k,
    position: at(position),
    yawDeg: origin.yawDeg + yawDeg,
  });
  const volume = (
    kind: string,
    v: { id: string; center: V3; half: V3; yawDeg: number; sound?: string },
  ): PrefabVolume => ({
    id: entityId(poi, kind, v.id),
    center: at(v.center),
    half: v.half,
    yawDeg: origin.yawDeg + v.yawDeg,
    ...(v.sound === undefined ? {} : { sound: v.sound }),
  });

  return {
    poi,
    jobs,
    rooms,
    doors,
    props,
    colliders,
    lights: prefab.lights.map(
      ({ leak, ...l }): PrefabLight => ({
        ...l,
        id: entityId(poi, 'light', l.id),
        position: at(l.position),
        ...(leak
          ? {
              leak: {
                door: entityId(poi, 'door', leak.door),
                position: at(leak.position),
                yawRad: normalizeAngle((origin.yawDeg + leak.yawDeg) * DEG),
                sizeM: leak.sizeM,
              },
            }
          : {}),
      }),
    ),
    markers: Object.fromEntries(
      Object.entries(prefab.markers).map(([name, m]) => [
        name,
        spot('marker', name, name, m.position, m.yawDeg),
      ]),
    ),
    hideSpots: prefab.hideSpots.map((h) => spot('hide', h.id, h.kind, h.position, h.yawDeg)),
    interactables: prefab.interactables.map((h) =>
      spot('interactable', h.id, h.kind, h.position, h.yawDeg),
    ),
    items: prefab.items.map(
      (h): PrefabItem => ({
        ...spot(
          'item',
          h.id,
          (h.item ?? h.document) as `item:${string}` | `doc:${string}`,
          h.position,
          h.yawDeg,
        ),
        count: h.count,
        ...(h.charges === undefined ? {} : { charges: h.charges }),
      }),
    ),
    containers: prefab.containers.map(
      (c): PrefabContainer => ({
        ...spot('container', c.id, 'container' as const, c.position, c.yawDeg),
        items: c.items.map((i) => ({
          item: i.item as `item:${string}`,
          count: i.count,
          ...(i.charges === undefined ? {} : { charges: i.charges }),
        })),
        ...(c.key === undefined ? {} : { key: c.key as `item:${string}` }),
      }),
    ),
    triggers: prefab.triggers.map((t) => volume('trigger', t)),
    audioZones: prefab.audioZones.map((t) => volume('audio', t)),
    decals: prefab.decals.map(({ id, position, yawDeg, ...rest }, i): PrefabDecal => {
      const key = decalKey(poi, id, i);
      return {
        ...rest,
        key,
        ...(id === undefined ? {} : { id: key }),
        position: at(position),
        yawRad: normalizeAngle((origin.yawDeg + yawDeg) * DEG),
      };
    }),
  };
}

function expandBuilding(
  b: PrefabBuilding,
  prefab: PoiPrefab,
  origin: PoiOrigin,
  O: Matrix4,
  kit: KitDef,
  jobs: PieceJob[],
  rooms: PrefabRoom[],
  doors: PrefabDoor[],
): void {
  const dims = kit.dims;
  const poi = prefab.poi;
  const [W, D] = b.footprint;
  const yawDeg = origin.yawDeg + b.yawDeg;
  if (b.storeys.some((s) => s.enterable)) {
    const off = ((yawDeg % 90) + 90) % 90;
    if (Math.min(off, 90 - off) > 1e-6) {
      throw new Error(
        `[prefab] ${prefab.id}: building "${b.id}" has enterable storeys at a world yaw of ` +
          `${yawDeg}° (POI ${origin.yawDeg}° + building ${b.yawDeg}°); rooms are axis-aligned ` +
          'boxes, so it must stand at a multiple of 90°',
      );
    }
  }
  const B = O.clone()
    .multiply(translate(...b.position))
    .multiply(turn(b.yawDeg * DEG));
  const groundY = _p.setFromMatrixPosition(B).y;
  const paint: Paint = b.paint;
  const job = (spec: KitPieceSpec, matrix: Matrix4, label: string, layer: PieceJob['layer']) =>
    jobs.push({ spec, matrix, paint, groundY, layer, label: `${b.id}/${label}` });

  let y = 0;
  b.storeys.forEach((s, si) => {
    const H = storeyHeight(s, dims);
    const t = s.thickness ?? dims.wallM;
    const ceiling = ceilingHeight(b, si, dims);
    const floorY = si === 0 ? PREFAB_DEFAULTS.groundFloorM : y;
    const room = s.enterable ? entityId(poi, 'room', roomLocalId(b.id, si)) : undefined;
    const roomsOf = room ? [room] : [];
    const portals: KitOpening[] = [];

    job(
      { kind: 'slab', width: W, depth: D, top: FLOOR_SLOT[s.floor] },
      B.clone().multiply(translate(0, floorY, 0)),
      `${si}/floor`,
      'shell',
    );

    for (const edge of PREFAB_EDGES) {
      const E = edgeMatrix(B, edge, W, D, y);
      const along = edge === 'back' || edge === 'front';
      const ext = along ? t / 2 : -t / 2;
      const openings = s.openings[edge] ?? [];
      job(
        {
          kind: 'wall',
          width: edgeLength(b, edge),
          height: H,
          thickness: t,
          extendStart: ext,
          extendEnd: ext,
          openings,
          plinth: s.plinth ?? si === 0,
          ...(s.outside ? { outside: s.outside } : {}),
          ...(s.inside ? { inside: s.inside } : {}),
        },
        E,
        `${si}/${edge}`,
        'shell',
      );
      wallOpenings(openings, E, t, edgeLength(b, edge), edge, si, roomsOf, 'shell');
      if (room) for (const o of openings) portals.push(portal(o, E, dims));
    }

    s.partitions.forEach((p, pi) => {
      const [x0, z0] = p.from;
      const [x1, z1] = p.to;
      const P = B.clone()
        .multiply(translate(x0, y, z0))
        .multiply(turn(Math.atan2(-(z1 - z0), x1 - x0)));
      const thickness = p.thickness ?? PREFAB_DEFAULTS.partitionM;
      const length = Math.abs(x1 - x0) + Math.abs(z1 - z0);
      job(
        {
          kind: 'wall',
          width: length,
          height: ceiling,
          thickness,
          openings: p.openings,
        },
        P,
        `${si}/p${pi}`,
        'interior',
      );
      wallOpenings(p.openings, P, thickness, length, `p${pi}`, si, roomsOf, 'interior');
    });

    if (room) rooms.push(roomBox(b, s, B, room, floorY, y + ceiling, portals, dims.wallM));
    y += H;
  });

  // The roof on the top storey's walls.
  const top = b.storeys[b.storeys.length - 1];
  const shape = roofShape(b.roof);
  const eaves = b.roof.eaves ?? (shape === 'lean-to' ? 'front' : 'back');
  const r = b.roof;
  job(
    {
      kind: 'roof',
      style: r.style,
      shape,
      width: edgeLength(b, eaves),
      depth: eaves === 'back' || eaves === 'front' ? D : W,
      wall: top?.thickness ?? dims.wallM,
      ...(r.pitchDeg === undefined ? {} : { pitchDeg: r.pitchDeg }),
      ...(r.overhangM === undefined ? {} : { overhang: r.overhangM }),
      ...(r.infill === undefined ? {} : { infill: r.infill }),
      ...(r.parapet === undefined ? {} : { parapet: r.parapet }),
    },
    edgeMatrix(B, eaves, W, D, y),
    'roof',
    'shell',
  );

  const base = (storey: number): number =>
    b.storeys.slice(0, storey).reduce((h, s) => h + storeyHeight(s, dims), 0);
  const thick = (storey: number): number => b.storeys[storey]?.thickness ?? dims.wallM;

  b.balconies.forEach((bal, i) => {
    job(
      { kind: 'balcony', width: bal.width, depth: bal.depth, railing: bal.railing },
      edgeMatrix(B, bal.edge, W, D, base(bal.storey)).multiply(
        onWallFace(bal.x, 0, bal.width, dims, thick(bal.storey)),
      ),
      `balcony ${i}`,
      'shell',
    );
  });

  b.stairs.forEach((st, i) => {
    const rise = stairsRise(b, st.storey, dims);
    const run = st.run ?? rise * PREFAB_DEFAULTS.stairs.runPerRise;
    const w = st.width ?? PREFAB_DEFAULTS.stairs.widthM;
    const t = thick(st.storey);
    const E = edgeMatrix(B, st.edge, W, D, base(st.storey));
    // The flight's own frame climbs +z with its width along x: turned to climb along the wall,
    // its width standing out from the outside face (−z).
    const m =
      st.climbs === 'left'
        ? E.multiply(translate(st.x, 0, -t / 2)).multiply(turn(Math.PI / 2))
        : E.multiply(translate(st.x, 0, -t / 2 - w)).multiply(turn(-Math.PI / 2));
    job({ kind: 'stairs', width: w, rise, run, outdoor: true }, m, `stairs ${i}`, 'shell');
  });

  /** A wall's shutters, awnings and doors. */
  function wallOpenings(
    openings: readonly PrefabOpening[],
    E: Matrix4,
    t: number,
    length: number,
    wall: string,
    storey: number,
    roomsOf: readonly string[],
    layer: PieceJob['layer'],
  ): void {
    let n = 0;
    for (const o of openings) {
      const { sill, height } = openingSpan(o, dims);
      if (o.rolling !== undefined) {
        job(
          { kind: 'shutter', width: o.width, height, open: o.rolling },
          E.clone().multiply(translate(o.x, sill, -t / 2)),
          `${storey}/${wall}/shutter@${o.x}`,
          layer,
        );
      }
      if (o.awning) {
        const a = PREFAB_DEFAULTS.awning;
        const x0 = Math.max(0, o.x - a.sideM);
        const x1 = Math.min(length, o.x + o.width + a.sideM);
        const above =
          sill + height + (o.rolling === undefined ? 0 : dims.rolling.housingM) + a.gapM;
        job(
          { kind: 'awning', width: x1 - x0, depth: o.kind === 'shopfront' ? a.shopM : a.depthM },
          E.clone().multiply(onWallFace(x0, above, x1 - x0, dims, t)),
          `${storey}/${wall}/awning@${o.x}`,
          layer,
        );
      }
      if (o.kind !== 'door') continue;
      const own = o.door;
      const index = n++;
      if (own?.state === 'none') continue;
      const side = own?.hinge ?? 'left';
      const f = (o.frame ?? true) ? dims.frame.faceM : 0;
      // Seen from outside (−z), the wall's x runs right to left: a left hinge is at the far end.
      const hx = side === 'left' ? o.x + o.width - f : o.x + f;
      const wallYaw = yawOf(E);
      doors.push({
        id: entityId(poi, 'door', doorLocalId(b.id, storey, wall, index, own?.id)),
        hinge: v3(_p.set(hx, sill, 0).applyMatrix4(E)),
        yawRad: normalizeAngle(side === 'left' ? wallYaw + Math.PI : wallYaw),
        side,
        width: o.width - 2 * f,
        height: height - f,
        state: own?.state ?? 'closed',
        outward: v3(_p.set(0, 0, -1).transformDirection(E)),
        rooms: roomsOf,
        ...(own?.creak === undefined ? {} : { creak: own.creak }),
      });
    }
  }
}

/** A storey's floor finish → the slab's top slot. */
const FLOOR_SLOT: Readonly<Record<PrefabStorey['floor'], KitSlot>> = {
  concrete: 'concrete',
  wood: 'wood',
  masonry: 'masonry',
};

/** An outside wall's opening as the room's portal, world space (as the kit records the cut). */
function portal(o: PrefabOpening, E: Matrix4, dims: KitDef['dims']): KitOpening {
  const { sill, height } = openingSpan(o, dims);
  const framed = o.kind !== 'shopfront' && (o.frame ?? true);
  return {
    kind: o.kind,
    center: v3(_p.set(o.x + o.width / 2, sill + height / 2, 0).applyMatrix4(E)),
    width: o.width,
    height,
    outward: v3(_p.set(0, 0, -1).transformDirection(E)),
    frameM: framed ? dims.frame.faceM : 0,
  };
}

/** The inner footprint from the floor to the ceiling, as a world AABB (yaw is a multiple of 90°). */
function roomBox(
  b: PrefabBuilding,
  s: PrefabStorey,
  B: Matrix4,
  id: string,
  floorY: number,
  ceilingY: number,
  portals: readonly KitOpening[],
  wallM: number,
): PrefabRoom {
  const h = (s.thickness ?? wallM) / 2;
  const [W, D] = b.footprint;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const x of [h, W - h]) {
    for (const yy of [floorY, ceilingY]) {
      for (const z of [h, D - h]) {
        _p.set(x, yy, z).applyMatrix4(B);
        for (let k = 0; k < 3; k++) {
          const c = _p.getComponent(k);
          min[k] = Math.min(min[k] ?? c, c);
          max[k] = Math.max(max[k] ?? c, c);
        }
      }
    }
  }
  return {
    id,
    building: b.id,
    min: [min[0] ?? 0, min[1] ?? 0, min[2] ?? 0],
    max: [max[0] ?? 0, max[1] ?? 0, max[2] ?? 0],
    reverb: s.reverb,
    portals,
  };
}

const normalizeAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
