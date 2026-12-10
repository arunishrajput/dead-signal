import { KIT } from '@content/buildings/kit';
import type { KitLooks } from '@content/schemas/kit.schema';
import { KIT_SLOTS } from '@content/schemas/kit.schema';
import type { LoadedTextureSet } from '@engine/assets';
import { ditherMask } from '@engine/render/tsl/dither';
import { noiseTex } from '@engine/render/tsl/noise-texture';
import type { SurfaceNodes } from '@engine/render/tsl/weathering';
import { coverageMask, rgb, rust, surface } from '@engine/render/tsl/weathering';
import { wetMaterial } from '@engine/render/tsl/wetness';
import { attribute, float, mix, normalMap, texture, uniform, uv, vec2, vec4 } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import type { KitSlot } from './kit-types';
import { kitGrime, kitMoss, kitPeel } from './kit-weathering';

/**
 * The building kit's materials (P10.1, ARCHITECTURE §9.1/§10.4): one TSL node material per
 * surface slot, shared by every batched building. They read the batch's attributes (`kit-batch.ts`):
 * `uv` in metres (texture sets tile at their real size), `exposure` (wetness, moss and rain
 * streaks only outdoors), `paint` (the lime-wash colour and how much has peeled) and `ground`
 * (the grime band rising from the ground). GDD §13: peeling pastel lime-wash over plaster and
 * brick, wet slate, rusted tin, moss on ledges, grime and streaks.
 *
 * Noise: walls fill the screen in town, so grime, peeling, moss, mottling and the brick patches
 * use the shared noise texture over the metre UVs (`kit-weathering.ts`); only the metal's rust
 * (bars and railings: little of the screen) uses the engine's MaterialX layer.
 */

export type KitMaterials = {
  readonly materials: Readonly<Record<KitSlot, MeshStandardNodeMaterial>>;
  dispose(): void;
};

export type KitMaterialOptions = {
  /** Loaded texture sets by asset id (`KIT_TEXTURE_IDS`); a missing one draws its tint flat. */
  readonly textures: ReadonlyMap<string, LoadedTextureSet>;
  /** The weather's wetness (P7.5); null keeps everything dry. */
  readonly wetness: UniformNode<'float', number> | null;
  readonly looks?: KitLooks;
  /**
   * A set that dissolves (`objectFadeMask`: a Bayer dither by each mesh's `userData.fade`, 0 gone
   * … 1 solid), for interiors fading in near a POI (P10.3). Default off: the shared shell set.
   */
  readonly fade?: boolean;
};

/**
 * TSL: true where a pixel of the object being drawn survives its `userData.fade` (a number 0 … 1,
 * default 1) against a 4×4 Bayer pattern; for `material.maskNode`. A per-object uniform
 * (`onObjectUpdate`), so every mesh sharing the material fades on its own, without a compile.
 */
export function objectFadeMask(): Node<'bool'> {
  const fade = uniform(1).onObjectUpdate(({ object }) => {
    const value: unknown = object?.userData.fade;
    return typeof value === 'number' ? value : 1;
  });
  return ditherMask(fade);
}

/** Every texture set the kit's looks name. */
export function kitTextureIds(looks: KitLooks = KIT.looks): readonly string[] {
  const ids = new Set<string>([looks.paint.texture, looks.paint.under.brick]);
  for (const slot of ['masonry', 'concrete', 'wood', 'tin', 'slate', 'stone'] as const) {
    ids.add(looks[slot].texture);
  }
  return [...ids];
}

type Sampled = {
  readonly color: Node<'vec3'>;
  readonly roughness: Node<'float'>;
  readonly metalness: Node<'float'>;
  readonly ao: Node<'float'> | null;
  readonly normal: Node<'vec3'> | null;
};

/** A texture set over the metre UVs at its real size (v flipped: KTX2 rows run top down). */
function sampleSet(
  set: LoadedTextureSet | undefined,
  fallback: string,
  normalScale: number,
  sizeOverrideM?: number,
): Sampled {
  const { albedo, normal, orm } = set?.maps ?? {};
  if (!set || !albedo) {
    return {
      color: rgb(fallback).mul(0.6),
      roughness: float(0.9),
      metalness: float(0),
      ao: null,
      normal: null,
    };
  }
  const size = sizeOverrideM ?? set.sizeM ?? 1;
  const metres = uv();
  const tile = vec2(metres.x, metres.y.negate()).div(size);
  const arm = orm ? texture(orm, tile) : null;
  return {
    color: texture(albedo, tile).rgb,
    roughness: arm ? arm.g : float(0.9),
    metalness: arm ? arm.b : float(0),
    ao: arm ? arm.r : null,
    // three's types don't model NormalMapNode as a vec3 node; it is one (view space).
    normal: normal
      ? (normalMap(texture(normal, tile), vec2(normalScale)) as unknown as Node<'vec3'>)
      : null,
  };
}

function finish(
  slot: KitSlot,
  s: SurfaceNodes,
  extra: { readonly normal?: Node<'vec3'> | null; readonly ao?: Node<'float'> | null },
  wet: { readonly porosity: number; readonly film?: number | undefined },
  wetness: UniformNode<'float', number> | null,
  exposure: Node<'float'>,
  mask: Node<'bool'> | null,
): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  m.name = mask ? `kit:${slot} (faded)` : `kit:${slot}`;
  if (mask) m.maskNode = mask;
  m.colorNode = vec4(s.color, 1);
  m.roughnessNode = s.roughness.clamp(0.04, 1);
  m.metalnessNode = s.metalness.clamp(0, 1);
  if (extra.normal) m.normalNode = extra.normal;
  if (extra.ao) m.aoNode = extra.ao;
  if (wetness) {
    wetMaterial(m, {
      wetness: wetness.mul(exposure),
      porosity: wet.porosity,
      ...(wet.film === undefined ? {} : { film: wet.film }),
    });
  }
  return m;
}

export function createKitMaterials(o: KitMaterialOptions): KitMaterials {
  const looks = o.looks ?? KIT.looks;
  const set = (id: string) => o.textures.get(id);
  const exposure = attribute('exposure', 'float');
  const paintAttr = attribute('paint', 'vec4');
  const metres = uv();
  const mask = o.fade ? objectFadeMask() : null;

  const textured = (slot: 'masonry' | 'concrete' | 'wood' | 'tin' | 'slate' | 'stone') => {
    const look = looks[slot];
    const t = sampleSet(set(look.texture), look.tint, look.normal);
    let s: SurfaceNodes = {
      color: t.color.mul(rgb(look.tint)).mul(look.gain),
      roughness: t.roughness.mul(look.roughness),
      metalness: t.metalness,
    };
    s = kitGrime(s, look.grime, exposure);
    s = kitMoss(s, look.moss, exposure.mul(look.moss.coverage));
    return finish(slot, s, t, look.wet, o.wetness, exposure, mask);
  };

  // Lime-wash: the vertex colour over the plaster's grain, blotchy, flaking to plaster and brick.
  const paint = (() => {
    const look = looks.paint;
    const plaster = sampleSet(set(look.texture), look.tint, look.normal);
    const brick = sampleSet(set(look.under.brick), look.under.plaster, 1);
    const mottle = noiseTex(metres, look.mottle.scaleM, 5);
    const blotch = mottle.x
      .sub(0.5)
      .mul(2 * look.mottle.amount)
      .add(1);
    const wash: SurfaceNodes = {
      color: paintAttr.rgb.mul(plaster.color).mul(look.gain).mul(blotch),
      roughness: plaster.roughness.mul(look.roughness),
      metalness: float(0),
    };
    const brickMask = coverageMask(
      noiseTex(metres, look.under.brickScaleM, 6).y,
      look.under.brickShare,
      0.05,
    );
    const under: SurfaceNodes = {
      color: mix(plaster.color.mul(rgb(look.under.plaster)).mul(look.gain), brick.color, brickMask),
      roughness: float(0.95),
      metalness: float(0),
    };
    // Damp outside faces peel most; rooms keep a little more of their wash.
    const peeled = paintAttr.w.mul(look.peel.max).mul(mix(float(0.7), float(1), exposure));
    let s = kitPeel(wash, under, {
      peeled,
      scaleM: look.peel.scaleM,
      edgeShadow: look.peel.edgeShadow,
    });
    s = kitGrime(s, look.grime, exposure);
    s = kitMoss(s, look.moss, exposure.mul(look.moss.coverage));
    return finish('paint', s, plaster, look.wet, o.wetness, exposure, mask);
  })();

  // Bars, railings, shutter boxes: old enamel rusting through.
  const metal = (() => {
    const look = looks.metal;
    let s = surface(look.color, look.roughness, look.metalness);
    s = rust(s, look.rust);
    s = kitGrime(s, look.grime, exposure);
    return finish('metal', s, {}, look.wet, o.wetness, exposure, mask);
  })();

  // A dim, dirty pane: no transparency, a dark reflective surface with grime and runs.
  const glass = (() => {
    const look = looks.glass;
    const n = noiseTex(vec2(metres.x, metres.y.div(4)), look.dirt.scaleM, 7);
    const dirty = coverageMask(n.x, look.dirt.coverage, 0.25);
    const s: SurfaceNodes = {
      color: mix(rgb(look.color), rgb(look.dirt.color), dirty.mul(0.8)),
      roughness: mix(float(look.roughness), float(look.dirt.roughness), dirty),
      metalness: float(0),
    };
    return finish('glass', s, {}, look.wet, o.wetness, exposure, mask);
  })();

  const materials: Record<KitSlot, MeshStandardNodeMaterial> = {
    paint,
    masonry: textured('masonry'),
    concrete: textured('concrete'),
    wood: textured('wood'),
    metal,
    tin: textured('tin'),
    slate: textured('slate'),
    stone: textured('stone'),
    glass,
  };
  return {
    materials,
    dispose() {
      for (const slot of KIT_SLOTS) materials[slot].dispose();
    },
  };
}
