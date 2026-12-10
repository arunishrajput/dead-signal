import { cascadeLayers, RENDER_LAYERS } from '@engine/render/layers';
import type { QualitySettings } from '@engine/render/quality';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import type { Camera, Object3D } from 'three/webgpu';
import { DirectionalLight, Matrix4, Vector3 } from 'three/webgpu';

/** How far the light sits from its target: only its direction matters. */
const LIGHT_DISTANCE_M = 100;
/** A dim night's cascades see only the layer nothing is on (P18.1, P18.7). */
const NOTHING = 1 << RENDER_LAYERS.none;
/** Casters this far beyond a cascade's box toward the light still cast into it (ridges, poles). */
const LIGHT_MARGIN_M = 120;
// Depth bias against acne (CSM scales it per cascade); normal bias for grazing slopes.
const SHADOW_BIAS = -0.0004;
const SHADOW_NORMAL_BIAS = 0.04;

export type KeyLight = {
  readonly light: DirectionalLight;
  /**
   * Points the light along `toward` (unit vector toward the sun or moon) with linear `rgb`; `dtS`
   * (the frame's seconds) times how long a dim night's cascades stay full after a flash.
   */
  update(toward: Vector3, rgb: Vector3, dtS?: number): void;
  /** Debug: cascades built (0 before the first frame) and, per cascade, how far its centre is
   * from a whole shadow texel in light space (0 when snapped). */
  debug(): {
    readonly cascades: number;
    readonly texelError: readonly number[];
    /** Per cascade: whether vegetation casts into it. */
    readonly vegetation: readonly boolean[];
    /** Whether the cascades draw their casters now, and how often that has switched (P18.8). */
    readonly drawing: boolean;
    readonly switches: number;
  };
  dispose(): void;
};

const _up = new Vector3(0, 1, 0);
const _orientation = new Matrix4();
const _inverse = new Matrix4();
const _p = new Vector3();

type ShadowSettings = QualitySettings['shadows'];

/** When a dim night may empty the cascades (P18.8). */
export type KeyShadowGate = {
  /** Has the scene been drawn yet (the loading screen's warm-up done)? Not before then. */
  readonly drawn: () => boolean;
  /** Frames the cascades still draw in full after that. */
  readonly frames: number;
  /** Seconds they stay full after the light was last bright (a strike's strokes flicker). */
  readonly holdS: number;
};

/**
 * Whether the cascades draw their casters this frame (P18.1, P18.8): bright enough for a shadow
 * to show; or not yet `warmFrames` frames drawn in full since the scene was first drawn (so their
 * passes' pipelines are compiled before a dim night stops drawing into them); or bright less than
 * `holdS` ago (`darkS`: seconds since), so a flickering flash switches them once, not each stroke.
 */
export function cascadesDraw(
  peak: number,
  minIntensity: number,
  fullFrames: number,
  warmFrames: number,
  darkS = Number.POSITIVE_INFINITY,
  holdS = 0,
): boolean {
  return peak >= minIntensity || fullFrames < warmFrames || darkS < holdS;
}

/**
 * The sun/moon light (P6.3, ARCHITECTURE §9.3): one directional light with cascaded shadows
 * (three's `CSMShadowNode`: cascade boxes sized by their frustum slice's diagonal, so they don't
 * resize as the view turns, and centred on whole shadow texels in light space, so the shadows
 * don't swim as the player walks). Cascades, their splits, map size and reach come from the
 * quality tier; vegetation and small casters cast into the nearest `vegetationCascades` only,
 * interiors into none (`engine/render/layers.ts`). A tier change makes a new light (never a toggled one, CONVENTIONS §5). The camera's projection is
 * watched so the cascades follow FOV and aspect changes.
 */
export function createKeyLight(
  scene: Object3D,
  camera: Camera,
  shadows: ShadowSettings,
  /** Below this intensity the cascades aren't redrawn (P18.1: too dim for a shadow to show). */
  minShadowIntensity = 0,
  gate: KeyShadowGate = { drawn: () => true, frames: 0, holdS: 0 },
): KeyLight {
  const light = new DirectionalLight(0xffffff, 0);
  light.name = 'key-light';
  light.castShadow = true;
  light.shadow.mapSize.set(shadows.sunMapSize, shadows.sunMapSize);
  light.shadow.bias = SHADOW_BIAS;
  light.shadow.normalBias = SHADOW_NORMAL_BIAS;
  light.shadow.camera.near = 1;
  light.shadow.camera.far = LIGHT_MARGIN_M + shadows.sunDistanceM * 2;
  const csm = new CSMShadowNode(light, {
    cascades: shadows.sunCascades,
    maxFar: shadows.sunDistanceM,
    // The tier's own splits, so vegetation's LOD0 range ends inside its cascades.
    mode: 'custom',
    customSplitsCallback: (_cascades, _near, _far, breaks) => {
      breaks.push(...shadows.sunSplits);
    },
    lightMargin: LIGHT_MARGIN_M,
  });
  let layersSet = false;
  // Blend across cascade borders instead of a visible seam.
  csm.fade = true;
  light.shadow.shadowNode = csm;
  scene.add(light);
  scene.add(light.target);
  const projection = new Matrix4().copy(camera.projectionMatrix);
  let drawing = true;
  /** Frames drawn with the cascades full since the scene was first drawn (capped at the warm-up's). */
  let fullFrames = 0;
  /** Seconds since the light was last bright enough for a shadow. */
  let darkS = Number.POSITIVE_INFINITY;
  let switches = 0;

  return {
    light,
    update(toward, rgb, dtS = 0) {
      light.position.copy(toward).multiplyScalar(LIGHT_DISTANCE_M);
      light.target.position.set(0, 0, 0);
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      const peak = Math.max(rgb.x, rgb.y, rgb.z);
      light.intensity = peak;
      if (peak > 0) light.color.setRGB(rgb.x / peak, rgb.y / peak, rgb.z / peak);
      // Once built (the first frame that used it), each cascade names what it sees.
      if (!layersSet && csm.lights.length > 0) {
        layersSet = true;
        csm.lights.forEach((cascade, i) => {
          const layers = cascade.shadow?.camera.layers;
          if (layers) layers.mask = cascadeLayers(i, shadows.vegetationCascades);
        });
      } else if (layersSet) {
        // Too dim to show a shadow (a rain or storm night): the cascades see nothing, so their
        // passes draw no object (P18.1). Only once they've drawn (and compiled) a frame. They
        // still render (an empty map): stopping them (`autoUpdate`) let lightning's first burst
        // resize a map that materials had bound unrendered, and on WebGL every draw after it bound
        // the deleted texture (and some failed: a sampler mismatch), P18.7. Not before the scene
        // has been drawn with them full (P18.8): a dim start would leave their pipelines unbuilt
        // until the first lightning, which then compiled them in one long frame. And a flash
        // holds them full `holdS` past its last bright frame (P18.8): switching them with each
        // stroke's flicker cost WebGPU and WebGL trains of 60–100 ms frames through every strike.
        if (drawing && gate.drawn() && fullFrames < gate.frames) fullFrames++;
        darkS = peak >= minShadowIntensity ? 0 : darkS + dtS;
        const draw = cascadesDraw(
          peak,
          minShadowIntensity,
          fullFrames,
          gate.frames,
          darkS,
          gate.holdS,
        );
        if (draw !== drawing) {
          drawing = draw;
          switches++;
          csm.lights.forEach((cascade, i) => {
            const layers = cascade.shadow?.camera.layers;
            if (layers) layers.mask = draw ? cascadeLayers(i, shadows.vegetationCascades) : NOTHING;
          });
        }
      }
      // Cascades are cut from the camera's frustum: redo them when FOV or aspect changed (only
      // once the node has been built, i.e. after the first frame that used it).
      if (csm.camera !== null && !projection.equals(camera.projectionMatrix)) {
        projection.copy(camera.projectionMatrix);
        csm.updateFrustums();
      }
    },
    debug() {
      // The light-space frame CSMShadowNode snaps in (a rotation only).
      _orientation.lookAt(light.position, light.target.position, _up);
      _inverse.copy(_orientation).invert();
      const texelError = csm.lights.map((cascade) => {
        const shadow = cascade.shadow;
        if (!shadow) return Number.NaN;
        const cam = shadow.camera;
        _p.copy(cascade.position).applyMatrix4(_inverse);
        const x = _p.x / ((cam.right - cam.left) / shadow.mapSize.width);
        const y = _p.y / ((cam.top - cam.bottom) / shadow.mapSize.height);
        return Math.max(Math.abs(x - Math.round(x)), Math.abs(y - Math.round(y)));
      });
      const vegetation = csm.lights.map((cascade) => {
        const layers = cascade.shadow?.camera.layers;
        // What three's shadow pass will use (a layer-0-only camera inherits the main camera's).
        return layers ? (layers.mask & (1 << RENDER_LAYERS.vegetation)) !== 0 : false;
      });
      return { cascades: csm.lights.length, texelError, vegetation, drawing, switches };
    },
    dispose() {
      scene.remove(light);
      scene.remove(light.target);
      // CSMShadowNode removes its cascade lights but leaves their shadow maps.
      const cascades = (csm as unknown as { _shadowNodes: { dispose(): void }[] })._shadowNodes;
      for (const node of cascades) node.dispose();
      csm.dispose();
      light.dispose();
    },
  };
}
