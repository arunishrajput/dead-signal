/**
 * The local light manager (P6.6, ARCHITECTURE §9.3): any number of registered lamps (streetlights,
 * later interior bulbs) share a fixed pool of three.js spot lights, a few of them shadowed. The
 * pool never changes size during play: adding or removing a light from the scene recompiles every
 * lit material, so unused slots sit at intensity 0 instead. A few times a second the most
 * important lamps (priority, size, nearness; the ones already lit win ties) take the slots; a lamp
 * fades in and out of its slot, and fades with distance before it reaches the cut-off, so nothing
 * pops. Every lamp's own output (on/off, dying, flicker) is computed every frame whether or not it
 * holds a slot, so its bulb can glow (`LocalLight.level`).
 */
import type { Object3D } from 'three/webgpu';
import { Group, SpotLight } from 'three/webgpu';
import type { FlickerProfile } from './flicker';
import { flickerAt } from './flicker';
import { lampShadowLayers } from './layers';

export type LocalLightDef = {
  readonly position: readonly [number, number, number];
  /** Unit vector it points along (default straight down). */
  readonly direction?: readonly [number, number, number];
  /** Linear RGB. */
  readonly color: readonly [number, number, number];
  /** Candela at full output. */
  readonly intensity: number;
  /** Where its light ends, m (three's `distance`). */
  readonly rangeM: number;
  /** Cone half-angle, radians (≤ π/2), and penumbra 0–1. */
  readonly angle: number;
  readonly penumbra: number;
  /** Larger wins a slot sooner (default 1). */
  readonly priority?: number;
  /** Wants one of the shadowed slots. */
  readonly shadow: boolean;
  /**
   * Lights the fog's haze (the volumetric pass, default true); read every frame, so a getter may
   * change it. P10.5b: an interior lamp only while the camera is in its room (the volume has no
   * shadows, so from outside its haze would glow through the walls). Copied to its slot as
   * `userData.haze` (`post/volumetric.ts` reads it).
   */
  readonly haze?: boolean;
  /**
   * Its range while it holds an unshadowed slot, m (default `rangeM`); read every frame and eased
   * over the pool's `slotFadeS`. P10.5b: an unshadowed interior lamp lights through its walls, so
   * seen from outside its room it reaches less far. Selection still ranks by `rangeM`.
   */
  readonly bareRangeM?: number;
  readonly flicker: FlickerProfile;
  /** Per-lamp variation of its flicker. */
  readonly seed: number;
  /**
   * It moves (P17: a carried flame): its slot follows `position` every frame (the owner writes
   * the array in place). Others are placed once, when they take a slot.
   */
  readonly moving?: boolean;
};

export type LocalLight = {
  readonly def: LocalLightDef;
  /** Its output this frame (state × flicker), 0–~1.3: for its bulb and glow. */
  readonly level: number;
  /** Whether it is (or is turning) on. */
  readonly on: boolean;
  /** Switches it, fading over `fadeS` (0 = at once). */
  setOn(on: boolean, fadeS?: number): void;
  /** Dies: a last stutter over `durationS`, then off. */
  die(durationS?: number): void;
  remove(): void;
};

export type LightPoolSettings = {
  /** Pool size: lamps lit at once. */
  readonly slots: number;
  /** How many of the slots cast shadows. */
  readonly shadowSlots: number;
  /** Lamps beyond this are never lit, m; they fade out over `fadeM` before it. */
  readonly maxDistanceM: number;
  readonly fadeM: number;
  /** Slot fade-in/out, s. */
  readonly slotFadeS: number;
  /** Shadow map size of the shadowed slots. */
  readonly shadowMapSize: number;
  /**
   * Whether lamp shadows include the vegetation layer (`RENDER_LAYERS`): shader-instanced
   * vegetation is drawn whole into every shadow map that sees it (~30 draws a lamp in a forest).
   */
  readonly vegetationShadows?: boolean;
};

/** One candidate for a slot (pure selection input). */
export type Candidate = {
  readonly distanceM: number;
  readonly rangeM: number;
  readonly priority: number;
  readonly shadow: boolean;
  /** Its output now: dark lamps don't need a slot. */
  readonly level: number;
  /** It holds a slot now (hysteresis). */
  readonly holding: boolean;
};

/** How much a lamp deserves a slot: priority × its reach over its distance; holders get a bonus. */
export function importance(c: Candidate, maxDistanceM: number): number {
  if (c.distanceM >= maxDistanceM || c.level <= 0) return 0;
  return ((c.priority * c.rangeM) / Math.max(c.distanceM, 1)) * (c.holding ? 1.25 : 1);
}

/**
 * Which candidates get a slot, most important first: one that wants a shadow takes a shadowed
 * slot while any is left, others (and shadow-wanters once those are gone) an unshadowed one; when
 * the unshadowed slots run out, a free shadowed one still lights a lamp (it casts a shadow it
 * didn't ask for). Returns per candidate -1 (none), 0 (unshadowed) or 1 (shadowed). Pure; `out`
 * is reused.
 */
export function selectSlots(
  candidates: readonly Candidate[],
  settings: Pick<LightPoolSettings, 'slots' | 'shadowSlots' | 'maxDistanceM'>,
  out: number[] = [],
): number[] {
  out.length = candidates.length;
  const order: number[] = [];
  for (let i = 0; i < candidates.length; i++) {
    out[i] = -1;
    if (importance(candidates[i] as Candidate, settings.maxDistanceM) > 0) order.push(i);
  }
  const score = order.map((i) => importance(candidates[i] as Candidate, settings.maxDistanceM));
  const ranked = order.map((i, k) => [i, score[k] as number] as const).sort((a, b) => b[1] - a[1]);
  const plainSlots = settings.slots - settings.shadowSlots;
  let shadows = 0;
  let plain = 0;
  for (const [i] of ranked) {
    const wants = (candidates[i] as Candidate).shadow;
    if (wants && shadows < settings.shadowSlots) {
      out[i] = 1;
      shadows++;
    } else if (plain < plainSlots) {
      out[i] = 0;
      plain++;
    } else if (shadows < settings.shadowSlots) {
      out[i] = 1;
      shadows++;
    }
  }
  return out;
}

type Lamp = {
  def: LocalLightDef;
  on: boolean;
  /** 0–1: the switch's fade. */
  power: number;
  fadeS: number;
  /** Seconds left of a death stutter (0 = not dying). */
  dyingS: number;
  dyingTotalS: number;
  level: number;
  /** 0–1: how far into its slot it has faded. */
  presence: number;
  slot: SpotLight | null;
  wantsShadowSlot: number;
  distanceM: number;
  removed: boolean;
};

/**
 * Something that casts and moves (a creature, a door's leaf): a shadowed lamp within its reach
 * redraws its map in the frames it moves (P18.1). `position` is read live.
 */
export type ShadowMover = {
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly radiusM: number;
  moving(): boolean;
};

export type LightManager = {
  /** The pool's lights: add it to the scene once (its size changes only with `setPool`). */
  readonly group: Object3D;
  /**
   * Replaces the pool (a quality tier change: the light set changes, so every lit material
   * recompiles once), or removes it (null). Registered lamps stay.
   */
  setPool(settings: LightPoolSettings | null): void;
  add(def: LocalLightDef): LocalLight;
  /** Re-selects at most `selectHz` a second and applies every frame. */
  update(x: number, y: number, z: number, timeS: number, dtS: number): void;
  /**
   * How lit a point is by the registered lamps, 0–1, whether or not they hold a slot: each lamp's
   * level × (1 − (d / range)²)² within its range, combined as 1 − Π(1 − c). Levels are those of
   * the last `update`. A loop over every lamp: call it a few times a second, not per object.
   */
  lightAt(x: number, y: number, z: number): number;
  /**
   * Shadowed lamps don't redraw their maps every frame (P18.1: lamps and rooms are still; two
   * lamps were 56 of the dhaba hall's 290 draws on WebGL High): only when placed, when
   * `invalidate`d (casters changed: a POI's interior casting, a tier), for a `moving` lamp, and
   * while a mover within the lamp's range moves. Returns the remover.
   */
  addMover(mover: ShadowMover): () => void;
  /** Every shadowed lamp redraws its map next frame (what casts near them changed). */
  invalidate(): void;
  stats(): { lamps: number; lit: number; shadowed: number; shadowRedraws: number };
  dispose(): void;
};

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** The manager with no pool yet when `settings` is null (`setPool` makes one). */
export function createLightManager(
  settings: LightPoolSettings | null,
  options: {
    readonly selectHz?: number;
    /**
     * Photosensitivity mode (P18.5): no strobing lamps; a failing lamp's strike and a dying
     * lamp's sputter (6–24 Hz, ~7.5 Hz) become smooth ramps.
     */
    readonly gentle?: () => boolean;
  } = {},
): LightManager {
  const group = new Group();
  group.name = 'local-lights';
  const empty: LightPoolSettings = {
    slots: 0,
    shadowSlots: 0,
    maxDistanceM: 0,
    fadeM: 1,
    slotFadeS: 0,
    shadowMapSize: 1,
  };
  let pool = settings ?? empty;
  // Shadowed slots first; each slot keeps its castShadow for life (CONVENTIONS §5).
  const makeSlots = (p: LightPoolSettings): SpotLight[] =>
    Array.from({ length: p.slots }, (_, i) => {
      const light = new SpotLight(0xffffff, 0);
      light.name = `local-light-${i}`;
      light.decay = 2;
      light.castShadow = i < p.shadowSlots;
      if (light.castShadow) {
        light.shadow.mapSize.set(p.shadowMapSize, p.shadowMapSize);
        light.shadow.camera.near = 0.3;
        light.shadow.bias = -0.0005;
        light.shadow.normalBias = 0.03;
        // Idle shadowed slots don't render their map, but each renders it once to begin with:
        // in three r186 a shadow map first rendered after materials have bound it leaves them
        // a destroyed texture (WebGPU validation errors every frame).
        light.shadow.autoUpdate = false;
        light.shadow.needsUpdate = true;
        // Rooms and small casters always, vegetation only if asked (engine/render/layers.ts).
        light.shadow.camera.layers.mask = lampShadowLayers(p.vegetationShadows === true);
      }
      group.add(light);
      group.add(light.target);
      return light;
    });
  let slots = makeSlots(pool);
  const holders = new Map<SpotLight, Lamp>();
  const lamps: Lamp[] = [];
  const candidates: Candidate[] = [];
  const picks: number[] = [];
  const selectEveryS = 1 / (options.selectHz ?? 10);
  let sinceSelectS = Number.POSITIVE_INFINITY;

  const release = (lamp: Lamp): void => {
    if (!lamp.slot) return;
    lamp.slot.intensity = 0;
    lamp.slot.userData.haze = true;
    lamp.slot.shadow.autoUpdate = false;
    holders.delete(lamp.slot);
    lamp.slot = null;
    lamp.presence = 0;
  };

  const select = (): void => {
    candidates.length = 0;
    for (const l of lamps) {
      candidates.push({
        distanceM: l.distanceM,
        rangeM: l.def.rangeM,
        priority: l.def.priority ?? 1,
        shadow: l.def.shadow,
        level: l.on || l.power > 0 || l.dyingS > 0 ? 1 : 0,
        holding: l.slot !== null,
      });
    }
    selectSlots(candidates, pool, picks);
    lamps.forEach((l, i) => {
      l.wantsShadowSlot = picks[i] ?? -1;
    });
  };

  /** A slot of the kind asked for that no lamp holds, or null (no allocation). */
  const freeSlot = (shadowed: boolean): SpotLight | null => {
    for (const s of slots) if (!holders.has(s) && s.castShadow === shadowed) return s;
    return null;
  };
  /** A holder of a slot of the kind asked for that is picked for the other kind, or null. */
  const misplacedIn = (shadowed: boolean): Lamp | null => {
    for (const [s, l] of holders) {
      if (
        s.castShadow === shadowed &&
        l.wantsShadowSlot >= 0 &&
        (l.wantsShadowSlot === 1) !== shadowed
      ) {
        return l;
      }
    }
    return null;
  };
  /** Puts a lamp in a slot at `presence`; `distance` (a moved lamp's) eases to its range. */
  const place = (l: Lamp, slot: SpotLight, presence: number, distance?: number): void => {
    holders.set(slot, l);
    l.slot = slot;
    l.presence = presence;
    const [px, py, pz] = l.def.position;
    const [dx, dy, dz] = l.def.direction ?? [0, -1, 0];
    slot.position.set(px, py, pz);
    slot.target.position.set(px + dx, py + dy, pz + dz);
    slot.updateMatrixWorld();
    slot.target.updateMatrixWorld();
    slot.color.setRGB(l.def.color[0], l.def.color[1], l.def.color[2]);
    const range = slot.castShadow ? l.def.rangeM : (l.def.bareRangeM ?? l.def.rangeM);
    slot.distance = slot.castShadow ? range : (distance ?? range);
    slot.angle = l.def.angle;
    slot.penumbra = l.def.penumbra;
    if (slot.castShadow) {
      slot.shadow.camera.far = l.def.rangeM;
      // Drawn now, then only as `update` asks (P18.1).
      slot.shadow.autoUpdate = false;
      slot.shadow.needsUpdate = true;
    }
  };
  const movers = new Set<ShadowMover>();
  let invalidated = false;
  let shadowRedraws = 0;
  /** Whether a mover within `l`'s range moved this frame. */
  const moverNear = (l: Lamp): boolean => {
    const [px, py, pz] = l.def.position;
    for (const m of movers) {
      const reach = l.def.rangeM + m.radiusM;
      const { x, y, z } = m.position;
      if ((x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2 > reach * reach) continue;
      if (m.moving()) return true;
    }
    return false;
  };
  /**
   * Moves a holder whose pick changed kind (a shadowed slot ↔ a plain one: P10.5b, the lamps in
   * the camera's room take the shadowed slots first) to a free slot of its new kind, or swaps it
   * with a holder misplaced the other way; at once, its light continuous (presence kept, range
   * eased). Otherwise it waits for a slot to be let go.
   */
  const move = (l: Lamp): void => {
    const from = l.slot;
    if (!from || l.wantsShadowSlot < 0) return;
    const wantShadow = l.wantsShadowSlot === 1;
    if (from.castShadow === wantShadow) return;
    const presence = l.presence;
    const distance = from.distance;
    const free = freeSlot(wantShadow);
    if (free) {
      release(l);
      place(l, free, presence, distance);
      return;
    }
    const other = misplacedIn(wantShadow);
    const to = other?.slot;
    if (!other || !to) return;
    const otherPresence = other.presence;
    const otherDistance = to.distance;
    release(l);
    release(other);
    place(l, to, presence, distance);
    place(other, from, otherPresence, otherDistance);
  };

  // Moves holders picked for the other kind of slot, then gives free slots to the selected lamps
  // without one (shadowed slots to those picked for them).
  const assign = (): void => {
    for (const l of lamps) move(l);
    for (const l of lamps) {
      if (l.wantsShadowSlot < 0 || l.slot) continue;
      const free = freeSlot(l.wantsShadowSlot === 1);
      if (free) place(l, free, 0);
    }
  };

  return {
    group,
    add(def) {
      const lamp: Lamp = {
        def,
        on: true,
        power: 1,
        fadeS: 0,
        dyingS: 0,
        dyingTotalS: 0,
        level: 1,
        presence: 0,
        slot: null,
        wantsShadowSlot: -1,
        distanceM: Number.POSITIVE_INFINITY,
        removed: false,
      };
      lamps.push(lamp);
      sinceSelectS = Number.POSITIVE_INFINITY;
      return {
        def,
        get level() {
          return lamp.level;
        },
        get on() {
          return lamp.on;
        },
        setOn(on, fadeS = 0) {
          lamp.on = on;
          lamp.fadeS = fadeS;
          lamp.dyingS = 0;
          if (fadeS <= 0) lamp.power = on ? 1 : 0;
        },
        die(durationS = 1.2) {
          if (!lamp.on && lamp.power === 0) return;
          lamp.dyingS = durationS;
          lamp.dyingTotalS = durationS;
        },
        remove() {
          if (lamp.removed) return;
          lamp.removed = true;
          release(lamp);
          lamps.splice(lamps.indexOf(lamp), 1);
        },
      };
    },
    update(x, y, z, timeS, dtS) {
      shadowRedraws = 0;
      const gentle = options.gentle?.() ?? false;
      for (const l of lamps) {
        const [px, py, pz] = l.def.position;
        l.distanceM = Math.hypot(px - x, py - y, pz - z);
        // The switch and the death stutter.
        if (l.dyingS > 0) {
          l.dyingS = Math.max(0, l.dyingS - dtS);
          if (l.dyingS === 0) {
            l.on = false;
            l.power = 0;
          }
        } else if (l.fadeS > 0) {
          const step = dtS / l.fadeS;
          l.power = l.on ? Math.min(1, l.power + step) : Math.max(0, l.power - step);
        }
        let level = l.power * flickerAt(l.def.flicker, timeS, l.def.seed, gentle);
        if (l.dyingS > 0) {
          // Sputters, dimmer and sparser toward the end; gently, it fades.
          const left = l.dyingS / l.dyingTotalS;
          if (gentle) level *= left;
          else {
            const on = Math.sin(timeS * 47 + l.def.seed) > 0.6 - left;
            level *= on ? 0.4 + 0.8 * left : 0.05;
          }
        }
        l.level = level;
      }
      sinceSelectS += dtS;
      if (sinceSelectS >= selectEveryS) {
        sinceSelectS = 0;
        select();
      }
      assign();
      const fade = pool.slotFadeS > 0 ? dtS / pool.slotFadeS : 1;
      for (const l of lamps) {
        if (!l.slot) continue;
        const keep = l.wantsShadowSlot >= 0;
        l.presence = keep ? Math.min(1, l.presence + fade) : Math.max(0, l.presence - fade);
        if (l.presence === 0 && !keep) {
          release(l);
          continue;
        }
        if (l.def.moving) {
          const [px, py, pz] = l.def.position;
          const [dx, dy, dz] = l.def.direction ?? [0, -1, 0];
          l.slot.position.set(px, py, pz);
          l.slot.target.position.set(px + dx, py + dy, pz + dz);
          l.slot.updateMatrixWorld();
          l.slot.target.updateMatrixWorld();
        }
        const far = smooth((pool.maxDistanceM - l.distanceM) / pool.fadeM);
        l.slot.intensity = l.def.intensity * l.level * l.presence * far;
        if (l.slot.castShadow && (invalidated || l.def.moving || moverNear(l))) {
          l.slot.shadow.needsUpdate = true;
        }
        if (l.slot.castShadow && l.slot.shadow.needsUpdate) shadowRedraws++;
        l.slot.userData.haze = l.def.haze !== false;
        if (!l.slot.castShadow) {
          const target = l.def.bareRangeM ?? l.def.rangeM;
          // A whole range over a slot fade, at most.
          const step = l.def.rangeM * Math.min(1, fade);
          l.slot.distance += Math.max(-step, Math.min(step, target - l.slot.distance));
        }
      }
      invalidated = false;
    },
    addMover(mover) {
      movers.add(mover);
      return () => {
        movers.delete(mover);
        // Where it stood is still in the maps.
        invalidated = true;
      };
    },
    invalidate() {
      invalidated = true;
    },
    lightAt(x, y, z) {
      let dark = 1;
      for (const l of lamps) {
        if (l.level <= 0) continue;
        const [px, py, pz] = l.def.position;
        const r = l.def.rangeM;
        const d2 = (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2;
        if (d2 >= r * r) continue;
        const f = 1 - d2 / (r * r);
        dark *= 1 - Math.min(1, l.level) * f * f;
      }
      return 1 - dark;
    },
    stats() {
      let lit = 0;
      let shadowed = 0;
      for (const [slot] of holders) {
        if (slot.intensity <= 0) continue;
        lit++;
        if (slot.castShadow) shadowed++;
      }
      return { lamps: lamps.length, lit, shadowed, shadowRedraws };
    },
    setPool(next) {
      // A new pool (a tier change): every lamp loses its slot and fades into a new one.
      for (const l of lamps) {
        l.slot = null;
        l.presence = 0;
      }
      holders.clear();
      for (const old of slots) {
        group.remove(old, old.target);
        old.dispose();
      }
      pool = next ?? empty;
      slots = makeSlots(pool);
      sinceSelectS = Number.POSITIVE_INFINITY;
    },
    dispose() {
      this.setPool(null);
      lamps.length = 0;
    },
  };
}
