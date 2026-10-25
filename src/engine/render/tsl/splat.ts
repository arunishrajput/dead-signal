/**
 * Terrain splatting (ARCHITECTURE §9.1): four ground layers projected from world XZ (terrain has
 * no UVs), blended by authored weights, plus triplanar rock where the caller says (slopes,
 * summits). Two variants: with normal maps (near chunks) and without (far chunks, where the
 * normal detail would have faded out anyway): 10 and 6 texture samples per pixel (4 albedo,
 * 2 shared normal maps, 2 + 2 biplanar rock).
 *
 * - **Breakup:** large-scale noise nudges the authored weights, so zone edges meander instead of
 *   following the circles and bands they were authored as.
 * - **Height blending:** each layer's albedo luminance acts as its height, so stones poke through
 *   mud and grass fills the gaps instead of the layers cross-fading (Mitchell, "Advanced Terrain
 *   Texture Splatting", 2012).
 * - **Anti-tiling without extra samples:** the layers' UVs are warped by a low-frequency noise,
 *   so a 2 m tile's pattern bends instead of lining up into a lattice; a low-frequency
 *   brightness variation breaks it further. (A second, rotated sample per layer hid it slightly
 *   better at twice the texture cost.)
 * - **Detail fade:** normal-map detail fades to the plain surface normal with distance.
 * - **Cost:** the noise is low-frequency (metres to tens of metres), so it is evaluated per
 *   vertex (`vertexStage`) and interpolated, not per pixel.
 * - **Normals:** layers can share a normal map (`normalOf`; each map is sampled once with the
 *   summed weight of the layers using it); the blended tangent-space normal is combined with the
 *   surface normal by whiteout blending in the top projection's frame (Right +x, Up −z, see
 *   `triplanar.ts`); rock uses the biplanar normal; the two mix by the rock amount. The warp
 *   bends the tangent frame only slightly (its gradient is small), so it is ignored.
 * - **Rock** is biplanar (the two most relevant of three projections, seamless).
 */
import {
  cameraPosition,
  float,
  luminance,
  max,
  mix,
  mx_noise_float,
  mx_noise_vec3,
  normalWorld,
  positionWorld,
  smoothstep,
  texture,
  transformNormalToView,
  vec2,
  vec3,
  vec4,
  vertexStage,
} from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';
import { biplanarColor, biplanarNormalWorld } from './triplanar';

export type SplatLayer = {
  readonly albedo: Texture;
  readonly normal?: Texture;
  /** World metres per tile. */
  readonly sizeM: number;
  readonly roughness: number;
};

export type SplatOptions = {
  readonly layers: readonly [SplatLayer, SplatLayer, SplatLayer, SplatLayer];
  /** Authored layer weights (summing to about 1), e.g. a vertex attribute. */
  readonly weights: Node<'vec4'>;
  readonly rock: SplatLayer & { readonly sharpness?: number };
  /** 0–1: how much rock covers the ground here (slope, height; the caller decides). */
  readonly rockAmount: Node<'float'>;
  /** Sample the normal maps (near) or keep the surface normal (far). */
  readonly normals: boolean;
  /** For each layer, the layer whose normal map it uses (default: its own). */
  readonly normalOf?: readonly [number, number, number, number];
  /** Weight added per unit of layer height (albedo luminance) before blending. */
  readonly blendHeight: number;
  /** Layers within this much of the strongest one still show (smaller = crisper edges). */
  readonly blendDepth: number;
  readonly breakup: { readonly scaleM: number; readonly amount: number };
  /** UV warp: the noise's scale, and how far it shifts the UVs (metres). */
  readonly uvWarp: { readonly scaleM: number; readonly amountM: number };
  readonly detailFade: { readonly nearM: number; readonly farM: number };
  readonly macro: { readonly scaleM: number; readonly amount: number };
};

export type SplatNodes = {
  readonly color: Node<'vec3'>;
  /** View-space normal for `material.normalNode`, or null: use the surface normal. */
  readonly normal: Node<'vec3'> | null;
  readonly roughness: Node<'float'>;
};

export function splatNodes(o: SplatOptions): SplatNodes {
  const p = positionWorld;
  const n = normalWorld;
  const flat = vec3(p.x, float(0), p.z);

  // Breakup: one vec3 of noise drives three channels; the fourth takes their opposite.
  const nz = vertexStage(mx_noise_vec3(flat.div(o.breakup.scaleM))).mul(o.breakup.amount);
  const nudged = max(
    o.weights.add(vec4(nz.x, nz.y, nz.z, nz.x.add(nz.y).add(nz.z).div(-3))),
    vec4(0),
  );

  // Warped ground UVs (metres), shared by every layer.
  const warp = vertexStage(mx_noise_vec3(flat.div(o.uvWarp.scaleM).add(vec3(31.7, 0, -12.3))));
  const ground = vec2(p.x, p.z).add(vec2(warp.x, warp.z).mul(o.uvWarp.amountM));

  const albedo = o.layers.map((layer) => texture(layer.albedo, ground.div(layer.sizeM)));
  // Height blend: a = weight + luminance·k; layers within `blendDepth` of the top one show.
  const heights = albedo.map((a, i) => {
    const w = [nudged.x, nudged.y, nudged.z, nudged.w][i] ?? float(0);
    return w.add(luminance(a.rgb).mul(o.blendHeight));
  });
  const [h0, h1, h2, h3] = heights as [Node<'float'>, Node<'float'>, Node<'float'>, Node<'float'>];
  const top = max(max(h0, h1), max(h2, h3)).sub(o.blendDepth);
  const raw = heights.map((h) => max(h.sub(top), float(0)));
  const [r0, r1, r2, r3] = raw as [Node<'float'>, Node<'float'>, Node<'float'>, Node<'float'>];
  const total = r0.add(r1).add(r2).add(r3).max(1e-4);
  const w = [r0, r1, r2, r3].map((r) => r.div(total));

  let groundColor: Node<'vec3'> = vec3(0);
  let groundRough: Node<'float'> = float(0);
  // Each normal map's weight: the sum over the layers that use it.
  const normalWeight: (Node<'float'> | null)[] = [null, null, null, null];
  o.layers.forEach((layer, i) => {
    const wi = w[i] ?? float(0);
    const color = albedo[i];
    if (color) groundColor = groundColor.add(color.rgb.mul(wi));
    groundRough = groundRough.add(wi.mul(layer.roughness));
    const source = o.normalOf?.[i] ?? i;
    normalWeight[source] = normalWeight[source]?.add(wi) ?? wi;
  });
  let tangent: Node<'vec3'> = vec3(0);
  if (o.normals) {
    o.layers.forEach((layer, i) => {
      const weight = normalWeight[i];
      if (!weight) return;
      const t = layer.normal
        ? texture(layer.normal, ground.div(layer.sizeM)).xyz.mul(2).sub(1)
        : vec3(0, 0, 1);
      tangent = tangent.add(t.mul(weight));
    });
  }

  const rockOptions = { scaleM: o.rock.sizeM, sharpness: o.rock.sharpness ?? 4 };
  const rockColor = biplanarColor(o.rock.albedo, rockOptions).rgb;
  const r = o.rockAmount.clamp(0, 1);
  const macro = float(1).add(
    vertexStage(mx_noise_float(p.div(o.macro.scaleM))).mul(o.macro.amount),
  );
  const color = mix(groundColor, rockColor, r).mul(macro);
  const roughness = mix(groundRough, float(o.rock.roughness), r);
  if (!o.normals) return { color, normal: null, roughness };

  // Normal detail fades out with distance.
  const distance = cameraPosition.sub(p).length();
  const fade = smoothstep(o.detailFade.nearM, o.detailFade.farM, distance);
  const t = mix(tangent, vec3(0, 0, 1), fade);
  // Whiteout in the top projection's frame (Right +x, Up −z, Normal +y).
  const groundNormal = vec3(t.x.add(n.x), t.z.mul(n.y), n.z.sub(t.y)).normalize();
  const rockNormal = o.rock.normal
    ? mix(biplanarNormalWorld(o.rock.normal, rockOptions), n, fade)
    : n;
  return {
    color,
    normal: transformNormalToView(mix(groundNormal, rockNormal, r).normalize()),
    roughness,
  };
}
