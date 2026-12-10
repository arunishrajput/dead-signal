import type { BuildingsTuning } from '@content/tuning/buildings';
import type { FlickerProfile } from '@engine/render/flicker';
import type { LightManager, LocalLight, LocalLightDef } from '@engine/render/light-manager';
import type { ShelterBox, Shelters } from '@engine/render/shelters';
import type { AmbientVolume, AmbientVolumes } from '@game/atmosphere/ambient-volumes';
import type { V3 } from '@game/buildings/kit-types';
import type { PrefabDoor, PrefabLight, PrefabRoom } from '@game/buildings/prefab-expand';
import { attribute, vec4 } from 'three/tsl';
import type { Frustum } from 'three/webgpu';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Sphere,
  SphereGeometry,
} from 'three/webgpu';
import type { BuildingTier } from './buildings-streamer';

/**
 * Interiors (P10.5, ARCHITECTURE §10.4): what a built POI's rooms, roofs and lamps do once it is
 * in the world. Each room (`PoiBuild.rooms`, an axis-aligned box from floor to ceiling) becomes an
 * ambient volume naming its reverb space, so inside it the sky's fill and reflection fade out
 * (P6.4), the reverb is the room's (P9.6) and the ambience goes `interior` (P9.4); each roof and
 * awning a shelter (P7.4: no rain under it, dust inside, drips off its eaves); each lamp a light
 * of the shared pool (P6.6) from its kind's preset, its bulb or tube glowing (one mesh per POI)
 * and a lantern's flame burning with its level. And the interior is drawn only from inside one of
 * the POI's rooms or through a portal: a door or window opening in a room's outside wall (a shut
 * door doesn't count) within `portalM`, facing the camera and in its view (portal-lite culling).
 * The pure parts are exported for tests; `createPoiInterior` registers and unregisters by the
 * POI's tier (volumes and lamps near, shelters while the shell shows).
 */

export type InteriorTuning = BuildingsTuning['interiors'];
export type LampPreset = InteriorTuning['lamps']['bulb'];
type Rgb = [number, number, number];

const DEG = Math.PI / 180;
const DOWN: V3 = [0, -1, 0];

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * A colour temperature as linear RGB, its brightest channel 1: Tanner Helland's fit of the
 * Planckian locus in sRGB (1000–40000 K, good to a few percent), linearised.
 */
export function kelvinToLinear(kelvin: number, out: Rgb = [0, 0, 0]): Rgb {
  const t = kelvin / 100;
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g =
    t <= 66
      ? 99.4708025861 * Math.log(t) - 161.1195681661
      : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  out[0] = toLinear(clamp01(r / 255));
  out[1] = toLinear(clamp01(g / 255));
  out[2] = toLinear(clamp01(b / 255));
  return out;
}

/** A room's ambient volume: its box, the tuning's scales and fade, and its reverb space. */
export function roomVolume(
  room: Pick<PrefabRoom, 'min' | 'max' | 'reverb'>,
  t: Pick<InteriorTuning, 'ambient' | 'environment' | 'fadeM'>,
): AmbientVolume {
  return {
    min: room.min,
    max: room.max,
    ambient: t.ambient,
    environment: t.environment,
    fadeM: t.fadeM,
    reverb: room.reverb,
  };
}

/** The index of the first room whose box, grown by `marginM`, holds the point; -1 if none. */
export function roomAt(
  rooms: readonly Pick<PrefabRoom, 'min' | 'max'>[],
  x: number,
  y: number,
  z: number,
  marginM: number,
): number {
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (!r) continue;
    if (
      x >= r.min[0] - marginM &&
      x <= r.max[0] + marginM &&
      y >= r.min[1] - marginM &&
      y <= r.max[1] + marginM &&
      z >= r.min[2] - marginM &&
      z <= r.max[2] + marginM
    ) {
      return i;
    }
  }
  return -1;
}

/** An opening in a room's outside wall the interior can be seen through. */
export type Portal = {
  readonly room: string;
  readonly kind: 'door' | 'window' | 'shopfront';
  /** The opening's middle, on the wall's centre plane (world). */
  readonly center: V3;
  /** The wall's outside normal. */
  readonly outward: V3;
  /** The opening's bounding sphere. */
  readonly radiusM: number;
  /** The door hung in it (EntityId), or null: always see-through (a doorway, a window). */
  readonly door: string | null;
};

/** A door's leaf's middle (its frame: translate(hinge) × rotateY(yaw), the leaf along +x). */
function leafMiddle(d: PrefabDoor): V3 {
  const half = d.width / 2;
  return [
    d.hinge[0] + half * Math.cos(d.yawRad),
    d.hinge[1] + d.height / 2,
    d.hinge[2] - half * Math.sin(d.yawRad),
  ];
}

/**
 * Every room's portals, each door opening matched to the door hung in it (the nearest leaf
 * middle within `matchM` of the opening's: doors stack storey over storey); a doorway without a
 * leaf (`state: 'none'`) stays open.
 */
export function roomPortals(
  rooms: readonly PrefabRoom[],
  doors: readonly PrefabDoor[],
  matchM: number,
): Portal[] {
  const middles = doors.map(leafMiddle);
  const out: Portal[] = [];
  for (const room of rooms) {
    for (const o of room.portals) {
      let door: string | null = null;
      let best = matchM;
      for (let i = 0; o.kind === 'door' && i < doors.length; i++) {
        const [mx, my, mz] = middles[i] ?? [Number.NaN, Number.NaN, Number.NaN];
        const dist = Math.hypot(mx - o.center[0], my - o.center[1], mz - o.center[2]);
        if (dist <= best) {
          best = dist;
          door = doors[i]?.id ?? null;
        }
      }
      out.push({
        room: room.id,
        kind: o.kind,
        center: o.center,
        outward: o.outward,
        radiusM: Math.hypot(o.width, o.height) / 2,
        door,
      });
    }
  }
  return out;
}

type Eye = { readonly x: number; readonly y: number; readonly z: number };
const _sphere = new Sphere();

/**
 * How far the camera at `eye` is from a portal it sees in through: in front of the portal's wall,
 * within `rangeM`, the portal's bounding sphere (grown by `marginM`) in the view frustum; else
 * Infinity. Allocation-free.
 */
export function portalView(
  p: Portal,
  eye: Eye,
  frustum: Frustum,
  rangeM: number,
  marginM: number,
): number {
  const dx = eye.x - p.center[0];
  const dy = eye.y - p.center[1];
  const dz = eye.z - p.center[2];
  if (dx * p.outward[0] + dy * p.outward[1] + dz * p.outward[2] <= 0) return Infinity;
  const d = Math.hypot(dx, dy, dz);
  if (d > rangeM) return Infinity;
  _sphere.center.set(p.center[0], p.center[1], p.center[2]);
  _sphere.radius = p.radiusM + marginM;
  return frustum.intersectsSphere(_sphere) ? d : Infinity;
}

/** The nearest portal seen through (`shut(door)` true: its door is shut), or Infinity. */
export function nearestPortal(
  portals: readonly Portal[],
  eye: Eye,
  frustum: Frustum,
  shut: (door: string) => boolean,
  rangeM: number,
  marginM: number,
): number {
  let best = Infinity;
  for (const p of portals) {
    if (p.door !== null && shut(p.door)) continue;
    best = Math.min(best, portalView(p, eye, frustum, rangeM, marginM));
  }
  return best;
}

/** The interior's opacity through a portal `distanceM` away: 1 to `portalM − fadeM`, 0 past. */
export function portalFade(distanceM: number, portalM: number, fadeM: number): number {
  return clamp01((portalM - distanceM) / fadeM);
}

/** A string's 32-bit FNV-1a hash: a lamp's flicker seed from its EntityId. */
export function hashId(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** A lamp's flicker: its preset's buzz, as deep as the prefab light's `flicker` (0–1) says. */
export function lampFlicker(preset: Pick<LampPreset, 'flicker'>, flicker = 0): FlickerProfile {
  const [d0, d1] = preset.flicker.depth;
  const depth = d0 + (d1 - d0) * clamp01(flicker);
  return depth > 0 ? { kind: 'buzz', depth, hz: preset.flicker.hz } : { kind: 'steady' };
}

/** A lamp's linear colour: the prefab's (sRGB hex), else its preset's temperature × tint. */
export function lampColor(light: Pick<PrefabLight, 'color'>, preset: LampPreset): Rgb {
  if (light.color !== undefined) {
    const c = new Color(light.color);
    return [c.r, c.g, c.b];
  }
  const out = kelvinToLinear(preset.kelvin);
  out[0] *= preset.tint[0];
  out[1] *= preset.tint[1];
  out[2] *= preset.tint[2];
  return out;
}

/**
 * A prefab light as a light pool lamp: a downward spot from its kind's preset, the prefab's
 * colour, intensity, range and flicker winning. Its `priority` is read at every selection:
 * below the streetlights' unless `inside()` (the player is in one of the POI's rooms), highest
 * `inRoom()` (in the lamp's own room: P10.5b, so it takes a shadowed slot first). Read every frame
 * (P10.5b), for an interior lamp seen from outside its room: no `haze` (the volume has no shadows,
 * so it glowed through the walls) and, in an unshadowed slot, `bareRangeM` × `bareRangeShare`.
 */
export function lampDef(
  light: PrefabLight,
  t: Pick<InteriorTuning, 'lamps' | 'priority' | 'bareRangeShare'>,
  inside: () => boolean,
  inRoom: () => boolean = inside,
): LocalLightDef {
  const preset = t.lamps[light.kind];
  const { priority } = t;
  const rangeM = light.rangeM ?? preset.rangeM;
  // Seen from its room (or an outdoor lamp): as it is.
  const whole = (): boolean => !light.interior || inRoom();
  return {
    position: light.position,
    direction: DOWN,
    color: lampColor(light, preset),
    intensity: light.intensity ?? preset.candela,
    rangeM,
    angle: Math.min(preset.angleDeg, 90) * DEG,
    penumbra: preset.penumbra,
    get priority() {
      if (light.interior && inRoom()) return priority.room;
      return inside() ? priority.inside : priority.outside;
    },
    get haze() {
      return whole();
    },
    get bareRangeM() {
      return whole() ? rangeM : rangeM * t.bareRangeShare;
    },
    shadow: preset.shadow,
    flicker: lampFlicker(preset, light.flicker),
    seed: hashId(light.id),
  };
}

/** One lamp's vertices in the glow mesh. */
export type GlowRange = { readonly start: number; readonly count: number };

/**
 * The glow of a POI's bare bulbs (a sphere) and tubes (a cylinder along the POI's x), and of its
 * lamps' light under shut doors (a strip, P18.7): one geometry with `position`, a `color` written
 * per frame (`setGlow`) and a 16-bit index; `ranges` and `leaks` per light (null: none here).
 * Null when nothing glows.
 */
export function lampGlowGeometry(
  lights: readonly PrefabLight[],
  yawRad: number,
  t: Pick<InteriorTuning, 'lamps' | 'glow'>,
): {
  readonly geometry: BufferGeometry;
  readonly ranges: readonly (GlowRange | null)[];
  readonly leaks: readonly (GlowRange | null)[];
} | null {
  const parts: { position: ArrayLike<number>; index: ArrayLike<number> }[] = [];
  const ranges: (GlowRange | null)[] = [];
  const leaks: (GlowRange | null)[] = [];
  let vertices = 0;
  let indices = 0;
  const add = (g: BufferGeometry): GlowRange => {
    const position = g.getAttribute('position').array;
    const index = g.getIndex()?.array ?? [];
    const count = position.length / 3;
    parts.push({ position, index });
    const range = { start: vertices, count };
    vertices += count;
    indices += index.length;
    g.dispose();
    return range;
  };
  for (const light of lights) {
    const glow = t.lamps[light.kind].glow;
    const leak = light.leak;
    leaks.push(
      leak
        ? add(
            new PlaneGeometry(leak.sizeM[0], leak.sizeM[1])
              .rotateY(leak.yawRad)
              .translate(leak.position[0], leak.position[1], leak.position[2]),
          )
        : null,
    );
    if (glow === 'flame') {
      ranges.push(null);
      continue;
    }
    const g =
      glow === 'bulb'
        ? new SphereGeometry(t.glow.bulbRadiusM, 10, 6)
        : new CylinderGeometry(t.glow.tubeRadiusM, t.glow.tubeRadiusM, t.glow.tubeLengthM, 8, 1)
            .rotateZ(Math.PI / 2)
            .rotateY(yawRad);
    g.translate(light.position[0], light.position[1], light.position[2]);
    ranges.push(add(g));
  }
  if (vertices === 0) return null;
  if (vertices > 65535) throw new Error('[interiors] too many glowing lamps for one 16-bit mesh');
  const position = new Float32Array(vertices * 3);
  const index = new Uint16Array(indices);
  let v = 0;
  let k = 0;
  for (const part of parts) {
    position.set(part.position, v * 3);
    for (let i = 0; i < part.index.length; i++) index[k + i] = (part.index[i] ?? 0) + v;
    v += part.position.length / 3;
    k += part.index.length;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  const color = new BufferAttribute(new Float32Array(vertices * 3), 3);
  color.setUsage(DynamicDrawUsage);
  geometry.setAttribute('color', color);
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return { geometry, ranges, leaks };
}

/** Writes one lamp's glow colour (linear, HDR) into its vertices. */
export function setGlow(
  geometry: BufferGeometry,
  range: GlowRange,
  r: number,
  g: number,
  b: number,
): void {
  const color = geometry.getAttribute('color') as BufferAttribute;
  const a = color.array as Float32Array;
  for (let i = range.start; i < range.start + range.count; i++) {
    a[i * 3] = r;
    a[i * 3 + 1] = g;
    a[i * 3 + 2] = b;
  }
  color.needsUpdate = true;
}

/** The glow meshes' shared material: unlit, the vertex colour (HDR: it blooms). */
export function createGlowMaterial(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = 'interior:glow';
  m.colorNode = vec4(attribute('color', 'vec3'), 1);
  return m;
}

/** What `createPoiInterior` needs from the build (`PoiBuild`). */
export type InteriorBuild = {
  readonly rooms: readonly PrefabRoom[];
  readonly doors: readonly PrefabDoor[];
  readonly lights: readonly PrefabLight[];
  readonly shelters: readonly ShelterBox[];
};

export type InteriorStats = {
  readonly poi: string;
  readonly rooms: number;
  readonly portals: number;
  /** Registered now: ambient volumes, shelters, lamps. */
  readonly volumes: number;
  readonly shelters: number;
  readonly lights: number;
  /** Lamps giving light now (level > 0.05). */
  readonly lit: number;
  readonly inside: boolean;
  readonly room: string | null;
  /** The interior is drawn, and its opacity from the view test. */
  readonly visible: boolean;
  readonly viewFade: number;
  /** The nearest portal seen through, m (null: none). */
  readonly portalM: number | null;
};

export type PoiInterior = {
  readonly poi: string;
  /** The glow of its bulbs and tubes (null: none): hang it while near. */
  readonly glow: BufferGeometry | null;
  /** Registers for the POI's tier: volumes and lamps near, shelters unless hidden. */
  setTier(tier: BuildingTier): void;
  /** The view test from the camera (`eye`, its frustum this frame). */
  view(eye: Eye, frustum: Frustum): void;
  /** Glow colours and flame levels from the lamps' levels (every frame, after the light pool). */
  updateLamps(): void;
  /** In one of its rooms (+ margin). */
  readonly inside: boolean;
  readonly room: string | null;
  /** The interior's opacity from the view test: 1 inside, by the nearest seen portal outside. */
  readonly viewFade: number;
  /**
   * The flame level per layer: the brightest lantern or oil lamp among its interior lights and
   * among its exterior ones (-1: no such lamp, the flames keep their default).
   */
  readonly flame: { readonly interior: number; readonly exterior: number };
  /** Debug: hold the view test's answer (true shown, false hidden, null follow it). */
  pin(shown: boolean | null): void;
  /** Switches every lamp on or off (null: as the prefab says), fading over `fadeS`. */
  switchLamps(on: boolean | null, fadeS?: number): void;
  /**
   * Switches one lamp by its entity id (`<poi>/light:<id>`, as the built POI names its lights;
   * null: as the prefab says), fading over `fadeS` (P17: the story's lamps). `switchLamps` still
   * overrides every lamp while it's set.
   */
  setLamp(id: string, on: boolean | null, fadeS?: number): void;
  stats(): InteriorStats;
  /** Unregisters everything and frees the glow. */
  dispose(): void;
};

type Lamp = {
  readonly light: PrefabLight;
  readonly def: LocalLightDef;
  readonly glow: GlowRange | null;
  /** Its light under a shut door (P18.7). */
  readonly leak: GlowRange | null;
  readonly flame: boolean;
  handle: LocalLight | null;
  /** Last glow level written (NaN: never). */
  written: number;
  leakWritten: number;
};

/** A built POI's interiors, registered by its tier (see the module comment). */
export function createPoiInterior(
  poi: string,
  build: InteriorBuild,
  yawRad: number,
  deps: {
    readonly ambient: AmbientVolumes;
    readonly shelters: Shelters;
    readonly lights: LightManager;
    /** Whether a door is shut (closed or locked): its portal hides the room. */
    readonly doorShut: (id: string) => boolean;
    readonly tuning: InteriorTuning;
  },
): PoiInterior {
  const t = deps.tuning;
  const { rooms } = build;
  const volumes = rooms.map((r) => roomVolume(r, t));
  const portals = roomPortals(rooms, build.doors, t.doorMatchM);
  const glow = lampGlowGeometry(build.lights, yawRad, t);
  const state = {
    inside: false,
    /** The camera's room's index in `rooms` (-1: none). */
    roomIndex: -1,
    room: null as string | null,
    viewFade: 0,
    seenM: Infinity,
    pinned: null as boolean | null,
  };
  const isInside = (): boolean => state.inside;
  // A lamp's room: the one its position is in (none: any of the POI's rooms counts).
  const lampRoomTest = (light: PrefabLight): (() => boolean) => {
    const own = roomAt(rooms, light.position[0], light.position[1], light.position[2], 0);
    return own < 0 ? isInside : () => state.roomIndex === own;
  };
  const lamps: Lamp[] = build.lights.map((light, i) => ({
    light,
    def: lampDef(light, t, isInside, lampRoomTest(light)),
    glow: glow?.ranges[i] ?? null,
    leak: glow?.leaks[i] ?? null,
    flame: t.lamps[light.kind].glow === 'flame',
    handle: null,
    written: Number.NaN,
    leakWritten: Number.NaN,
  }));
  const flame = { interior: -1, exterior: -1 };
  const volumeRemovers: (() => void)[] = [];
  const shelterRemovers: (() => void)[] = [];
  let near = false;
  let sheltered = false;
  let switched: boolean | null = null;
  const single = new Map<string, boolean>();
  const lampOn = (l: Lamp): boolean => switched ?? single.get(l.light.id) ?? l.light.on;

  const setNear = (on: boolean): void => {
    if (on === near) return;
    near = on;
    if (on) {
      for (const v of volumes) volumeRemovers.push(deps.ambient.add(v));
      for (const l of lamps) {
        l.handle = deps.lights.add(l.def);
        if (!lampOn(l)) l.handle.setOn(false);
      }
    } else {
      for (const remove of volumeRemovers) remove();
      volumeRemovers.length = 0;
      for (const l of lamps) {
        l.handle?.remove();
        l.handle = null;
      }
    }
  };
  const setSheltered = (on: boolean): void => {
    if (on === sheltered) return;
    sheltered = on;
    if (on) for (const s of build.shelters) shelterRemovers.push(deps.shelters.add(s));
    else {
      for (const remove of shelterRemovers) remove();
      shelterRemovers.length = 0;
    }
  };

  return {
    poi,
    glow: glow?.geometry ?? null,
    setTier(tier) {
      setSheltered(tier !== 'hidden');
      setNear(tier === 'near');
    },
    view(eye, frustum) {
      const i = roomAt(rooms, eye.x, eye.y, eye.z, t.insideMarginM);
      state.inside = i >= 0;
      state.roomIndex = i;
      state.room = rooms[i]?.id ?? null;
      if (state.inside) {
        state.seenM = 0;
        state.viewFade = 1;
      } else if (!near) {
        state.seenM = Infinity;
        state.viewFade = 0;
      } else {
        state.seenM = nearestPortal(
          portals,
          eye,
          frustum,
          deps.doorShut,
          t.portalM,
          t.portalMarginM,
        );
        state.viewFade = portalFade(state.seenM, t.portalM, t.portalFadeM);
      }
      if (state.pinned !== null) state.viewFade = state.pinned ? 1 : 0;
    },
    updateLamps() {
      const gain = t.glow.intensity;
      flame.interior = -1;
      flame.exterior = -1;
      for (const l of lamps) {
        // Far (not in the pool), a lamp that is on still burns: its flame keeps showing.
        const level = l.handle ? l.handle.level : lampOn(l) ? 1 : 0;
        if (l.flame) {
          if (l.light.interior) flame.interior = Math.max(flame.interior, level);
          else flame.exterior = Math.max(flame.exterior, level);
        }
        if (!glow) continue;
        const [r, g, b] = l.def.color;
        // Its light under its door, while the door is shut (P18.7).
        const leak = l.leak && l.light.leak && deps.doorShut(l.light.leak.door) ? level : 0;
        // Written when it changed (NaN, never written, compares false: written).
        if (l.leak && !(Math.abs(leak - l.leakWritten) < 1e-3)) {
          l.leakWritten = leak;
          const k = t.glow.leakIntensity * leak;
          setGlow(glow.geometry, l.leak, r * k, g * k, b * k);
        }
        if (!l.glow || Math.abs(level - l.written) < 1e-3) continue;
        l.written = level;
        const k = gain * level;
        setGlow(glow.geometry, l.glow, r * k, g * k, b * k);
      }
    },
    get inside() {
      return state.inside;
    },
    get room() {
      return state.room;
    },
    get viewFade() {
      return state.viewFade;
    },
    flame,
    pin(shown) {
      state.pinned = shown;
    },
    switchLamps(on, fadeS = 0) {
      switched = on;
      for (const l of lamps) l.handle?.setOn(lampOn(l), fadeS);
    },
    setLamp(id, on, fadeS = 0) {
      if (on === null) single.delete(id);
      else single.set(id, on);
      for (const l of lamps) if (l.light.id === id) l.handle?.setOn(lampOn(l), fadeS);
    },
    stats() {
      let lights = 0;
      let lit = 0;
      for (const l of lamps) {
        if (!l.handle) continue;
        lights++;
        if (l.handle.level > 0.05) lit++;
      }
      return {
        poi,
        rooms: rooms.length,
        portals: portals.length,
        volumes: volumeRemovers.length,
        shelters: shelterRemovers.length,
        lights,
        lit,
        inside: state.inside,
        room: state.room,
        visible: state.viewFade > 0,
        viewFade: state.viewFade,
        portalM: Number.isFinite(state.seenM) ? state.seenM : null,
      };
    },
    dispose() {
      setNear(false);
      setSheltered(false);
      glow?.geometry.dispose();
    },
  };
}
