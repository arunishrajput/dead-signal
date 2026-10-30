import { KIT } from '@content/buildings/kit';
import type { KitLooks } from '@content/schemas/kit.schema';
import { KIT_SLOTS } from '@content/schemas/kit.schema';
import type { LoadedTextureSet } from '@engine/assets';
import { noiseTex } from '@engine/render/tsl/noise-texture';
import type { SurfaceNodes } from '@engine/render/tsl/weathering';
import {
  coverageMask,
  moss,
  peelingPaint,
  rgb,
  rust,
  surface,
} from '@engine/render/tsl/weathering';
import { wetMaterial } from '@engine/render/tsl/wetness';
import {
  attribute,
  float,
  mix,
  normalMap,
  normalWorld,
  smoothstep,
  texture,
  uv,
  vec2,
  vec4,
} from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import type { KitSlot } from './kit-types';

/**
 * The building kit's materials (P10.1, ARCHITECTURE §9.1/§10.4): one TSL node material per
 * surface slot, shared by every batched building. They read the batch's attributes (`kit-batch.ts`):
 * `uv` in metres (texture sets tile at their real size), `exposure` (wetness, moss and rain
 * streaks only outdoors), `paint` (the lime-wash colour and how much has peeled) and `ground`
 * (the grime band rising from the ground). GDD §13: peeling pastel lime-wash over plaster and
 * brick, wet slate, rusted tin, moss on ledges, grime and streaks.
 *
 * Noise: grime, mottling and the brick patches use the shared noise texture over the metre UVs
 * (one fetch for several masks; walls cover the screen in town); the engine's peeling-paint, moss
 * and rust layers use MaterialX noise (ARCHITECTURE §9.1).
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
};

/** Every texture set the kit's looks name. */
export function kitTextureIds(looks: KitLooks = KIT.looks): readonly string[] {
  const ids = new Set<string>([looks.paint.texture, looks.paint.under.brick]);
  for (const slot of ['masonry', 'concrete', 'wood', 'tin', 'slate'] as const) {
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

type GrimeLook = KitLooks['masonry']['grime'];

/**
 * Grime: dirt patches, a band rising from the ground (splash-back, damp), and rain streaks down
 * outside faces (fading as faces turn up; × exposure).
 */
function kitGrime(base: SurfaceNodes, g: GrimeLook, exposure: Node<'float'>): SurfaceNodes {
  const metres = uv();
  const height = attribute('ground', 'float');
  const n = noiseTex(metres, g.scaleM, 1);
  const patches = coverageMask(n.x, 0.4, 0.2);
  const band = float(1)
    .sub(smoothstep(0, g.groundM, height))
    .mul(n.y.add(0.45))
    .clamp(0, 1);
  // Streaks: noise stretched 12× along v (down a wall, down a roof's slope).
  const streak = noiseTex(vec2(metres.x, metres.y.div(12)), g.scaleM * 0.15, 3).z;
  const streaks = coverageMask(streak, 0.35, 0.12)
    .mul(float(1).sub(normalWorld.y.abs()))
    .mul(exposure)
    .mul(g.streaks);
  const mask = patches.mul(0.55).max(band).max(streaks.mul(0.75)).clamp(0, 1).mul(g.amount);
  const dirt = mix(base.color.mul(0.45), rgb(g.color), 0.6);
  return {
    color: mix(base.color, dirt, mask),
    roughness: mix(base.roughness, float(0.95), mask),
    metalness: mix(base.metalness, float(0), mask),
  };
}

function finish(
  slot: KitSlot,
  s: SurfaceNodes,
  extra: { readonly normal?: Node<'vec3'> | null; readonly ao?: Node<'float'> | null },
  wet: { readonly porosity: number; readonly film?: number | undefined },
  wetness: UniformNode<'float', number> | null,
  exposure: Node<'float'>,
): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  m.name = `kit:${slot}`;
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

  const textured = (slot: 'masonry' | 'concrete' | 'wood' | 'tin' | 'slate') => {
    const look = looks[slot];
    const t = sampleSet(set(look.texture), look.tint, look.normal);
    let s: SurfaceNodes = {
      color: t.color.mul(rgb(look.tint)).mul(look.gain),
      roughness: t.roughness.mul(look.roughness),
      metalness: t.metalness,
    };
    s = kitGrime(s, look.grime, exposure);
    s = moss(s, { ...look.moss, coverage: exposure.mul(look.moss.coverage) });
    return finish(slot, s, t, look.wet, o.wetness, exposure);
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
    let s = peelingPaint(wash, under, {
      peeled,
      scaleM: look.peel.scaleM,
      edgeShadow: look.peel.edgeShadow,
    });
    s = kitGrime(s, look.grime, exposure);
    s = moss(s, { ...look.moss, coverage: exposure.mul(look.moss.coverage) });
    return finish('paint', s, plaster, look.wet, o.wetness, exposure);
  })();

  // Bars, railings, shutter boxes: old enamel rusting through.
  const metal = (() => {
    const look = looks.metal;
    let s = surface(look.color, look.roughness, look.metalness);
    s = rust(s, look.rust);
    s = kitGrime(s, look.grime, exposure);
    return finish('metal', s, {}, look.wet, o.wetness, exposure);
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
    return finish('glass', s, {}, look.wet, o.wetness, exposure);
  })();

  const materials: Record<KitSlot, MeshStandardNodeMaterial> = {
    paint,
    masonry: textured('masonry'),
    concrete: textured('concrete'),
    wood: textured('wood'),
    metal,
    tin: textured('tin'),
    slate: textured('slate'),
    glass,
  };
  return {
    materials,
    dispose() {
      for (const slot of KIT_SLOTS) materials[slot].dispose();
    },
  };
}
