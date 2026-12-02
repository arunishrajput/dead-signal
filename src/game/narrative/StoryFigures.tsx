import type { StoryFigureId } from '@content/narrative/figures';
import { STORY_FIGURES } from '@content/narrative/figures';
import { instantiateModel } from '@engine/assets/loaders';
import { log } from '@engine/core/log';
import { exposeDebugState } from '@engine/debug/ds';
import { warmInPlace } from '@engine/render/precompile';
import { useAssets } from '@game/assets/AssetProvider';
import type { AssetId } from '@generated/assets';
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { floor, rand, screenCoordinate, time, vec3, vec4 } from 'three/tsl';
import type { Object3D } from 'three/webgpu';
import { Group, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import type { Point } from './actions';
import type { StoryFiguresApi } from './story-figures-api';

const figuresLog = log.logger('narrative');
const DEG = Math.PI / 180;
/** Hidden figures wait this far below the world (drawn once there for the warm-up). */
const AWAY_Y = -10_000;

/** The Vetala's face (GDD §3: "a radio-static face"): grey snow, a new field 30 times a second. */
function createStaticMaterial(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = 'vetala static';
  const cell = floor(screenCoordinate.xy.div(2)).add(floor(time.mul(30)).mul(17.17));
  const n = rand(cell);
  m.colorNode = vec4(vec3(n.mul(0.55).add(0.08)), 1);
  m.fog = false;
  return m;
}

/**
 * The story's still figures (P17.2–P17.5): every pose preloaded at mount and drawn once out of
 * sight (no compile on first show), then hidden; a scene's `figure` step shows one at a point and
 * facing, or hides it. The Vetala's face material is replaced with radio static. Debug:
 * `__DS__.state().figures`.
 */
export function StoryFigures({
  port,
}: {
  readonly port: { current: StoryFiguresApi | null };
}): null {
  const assets = useAssets();
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    const root = new Group();
    root.name = 'story figures';
    scene.add(root);
    const shown = new Set<string>();
    const figures = new Map<string, Object3D>();
    const staticMaterial = createStaticMaterial();
    const held: AssetId[] = [];
    let live = true;
    let unwarm = (): void => {};
    const ids = Object.keys(STORY_FIGURES) as StoryFigureId[];
    void Promise.all(
      ids.map(async (id) => {
        const def = STORY_FIGURES[id];
        const asset = def.asset as AssetId;
        try {
          const loaded = await assets.acquireModel(asset);
          if (!live) {
            assets.release(asset);
            return;
          }
          held.push(asset);
          const copy = instantiateModel(loaded);
          copy.name = id;
          copy.position.y = AWAY_Y;
          copy.traverse((o) => {
            if (!(o instanceof Mesh)) return;
            o.castShadow = false;
            const material = o.material as { name?: string };
            if (def.staticFace && material.name === def.staticFace) o.material = staticMaterial;
          });
          root.add(copy);
          figures.set(id, copy);
        } catch (e) {
          figuresLog.warn(`figure ${id}: ${asset} not loaded (${String(e)})`);
        }
      }),
    ).then(() => {
      if (live) unwarm = warmInPlace(root);
    });

    const api: StoryFiguresApi = {
      set(id, at: Point | null, yawDeg) {
        const figure = figures.get(id);
        if (!figure) {
          figuresLog.warn(`figure ${id}: not loaded`);
          return;
        }
        if (at) {
          figure.position.set(at.x, at.y, at.z);
          figure.rotation.set(0, yawDeg * DEG, 0);
          shown.add(id);
        } else {
          figure.position.y = AWAY_Y;
          shown.delete(id);
        }
      },
      shown: () => [...shown],
    };
    port.current = api;
    const removeDebug = exposeDebugState('figures', () => ({
      loaded: [...figures.keys()],
      shown: [...shown],
    }));
    return () => {
      live = false;
      removeDebug();
      unwarm();
      if (port.current === api) port.current = null;
      scene.remove(root);
      staticMaterial.dispose();
      for (const asset of held) assets.release(asset);
    };
  }, [assets, scene, port]);
  return null;
}
