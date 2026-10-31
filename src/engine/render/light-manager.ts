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
import { RENDER_LAYERS } from './layers';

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
  readonly flicker: FlickerProfile;
  /** Per-lamp variation of its flicker. */
  readonly seed: number;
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
  stats(): { lamps: number; lit: number; shadowed: number };
  dispose(): void;
};

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** The manager with no pool yet when `settings` is null (`setPool` makes one). */
export function createLightManager(
  settings: LightPoolSettings | null,
  options: { readonly selectHz?: number } = {},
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
        // Layer 0 alone would inherit the player camera's layers (three r186's shadow pass).
        if (p.vegetationShadows) light.shadow.camera.layers.enableAll();
        else light.shadow.camera.layers.enable(RENDER_LAYERS.none);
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

  // Gives free slots to the selected lamps without one (shadowed slots to those picked for them).
  const assign = (): void => {
    for (const l of lamps) {
      if (l.wantsShadowSlot < 0 || l.slot) continue;
      const wantShadow = l.wantsShadowSlot === 1;
      const free = slots.find((s) => !holders.has(s) && s.castShadow === wantShadow);
      if (!free) continue;
      holders.set(free, l);
      l.slot = free;
      l.presence = 0;
      const [px, py, pz] = l.def.position;
      const [dx, dy, dz] = l.def.direction ?? [0, -1, 0];
      free.position.set(px, py, pz);
      free.target.position.set(px + dx, py + dy, pz + dz);
      free.updateMatrixWorld();
      free.target.updateMatrixWorld();
      free.color.setRGB(l.def.color[0], l.def.color[1], l.def.color[2]);
      free.distance = l.def.rangeM;
      free.angle = l.def.angle;
      free.penumbra = l.def.penumbra;
      if (free.castShadow) {
        free.shadow.camera.far = l.def.rangeM;
        free.shadow.autoUpdate = true;
      }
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
        let level = l.power * flickerAt(l.def.flicker, timeS, l.def.seed);
        if (l.dyingS > 0) {
          // Sputters, dimmer and sparser toward the end.
          const left = l.dyingS / l.dyingTotalS;
          const on = Math.sin(timeS * 47 + l.def.seed) > 0.6 - left;
          level *= on ? 0.4 + 0.8 * left : 0.05;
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
        const far = smooth((pool.maxDistanceM - l.distanceM) / pool.fadeM);
        l.slot.intensity = l.def.intensity * l.level * l.presence * far;
        l.slot.userData.haze = l.def.haze !== false;
      }
    },
    stats() {
      let lit = 0;
      let shadowed = 0;
      for (const [slot] of holders) {
        if (slot.intensity <= 0) continue;
        lit++;
        if (slot.castShadow) shadowed++;
      }
      return { lamps: lamps.length, lit, shadowed };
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
