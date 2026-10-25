import type { Vec3Tuple } from '@content/schemas/level.schema';
import { VIEWER_TUNING } from '@content/tuning/viewer';
import { displayCopy } from '@engine/assets';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerOverlayLine } from '@engine/debug/overlay';
import { registerDebugFolder } from '@engine/debug/panel';
import { useAssets } from '@game/assets/AssetProvider';
import type { AssetId } from '@generated/assets';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Texture } from 'three/webgpu';
import { Box3, PerspectiveCamera, Sphere, Vector3 } from 'three/webgpu';
import { z } from 'zod';
import { exhibitName, galleryIds, nearestExhibit } from './gallery-layout';

const viewerLog = log.logger('viewer');

const CreditsSchema = z.object({
  assets: z.array(
    z.object({ id: z.string(), title: z.string(), author: z.string(), license: z.string() }),
  ),
});
type Credit = z.output<typeof CreditsSchema>['assets'][number];

const _box = new Box3();
const _sphere = new Sphere();
const _center = new Vector3();

/**
 * The asset viewer's controls (`?level=assets`, P3.8): pick an exhibit, light the yard with a
 * night HDRI, and (debug) circle the exhibit with a turntable camera. Driven from the debug
 * panel's Viewer folder and `__DS__.viewer`; the overlay names what you're looking at.
 */
export function AssetViewer({ origin }: { readonly origin: Vec3Tuple }): null {
  const assets = useAssets();
  const { registry } = assets;
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  const get = useThree((s) => s.get);
  const set = useThree((s) => s.set);
  const ids = useMemo(() => galleryIds(registry.ids, registry.get), [registry]);
  const hdris = useMemo(
    () => registry.ids.filter((id) => registry.get(id).type === 'hdri'),
    [registry],
  );

  const [focus, setFocus] = useState(0);
  const [environment, setEnvironment] = useState<AssetId | null>(null);
  const [orbit, setOrbit] = useState(false);
  const live = useRef({ focus, environment, orbit });
  live.current = { focus, environment, orbit };
  const credits = useRef(new Map<string, Credit>());

  // The credits ledger, for the overlay line (the build writes it next to the assets).
  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}credits.json`)
      .then((r) => r.json())
      .then((json: unknown) => {
        if (cancelled) return;
        for (const c of CreditsSchema.parse(json).assets) credits.current.set(c.id, c);
      })
      .catch((error: unknown) => viewerLog.warn(`credits.json unavailable: ${String(error)}`));
    return () => {
      cancelled = true;
    };
  }, []);

  // Environment: an HDRI from the asset cache as the scene's lighting and background.
  useEffect(() => {
    if (environment === null) return;
    const previous = { background: scene.background, environment: scene.environment };
    let mounted = true;
    let failed = false;
    let background: Texture | null = null;
    assets.acquireHdri(environment).then(
      (texture) => {
        if (!mounted) return;
        background = displayCopy(texture);
        scene.environment = texture;
        scene.background = background;
        scene.environmentIntensity = VIEWER_TUNING.environmentIntensity;
        scene.backgroundIntensity = VIEWER_TUNING.environmentIntensity;
      },
      (error: unknown) => {
        failed = true;
        viewerLog.error(`failed to load ${environment}: ${String(error)}`);
      },
    );
    return () => {
      mounted = false;
      scene.background = previous.background;
      scene.environment = previous.environment;
      background?.dispose();
      if (!failed) assets.release(environment);
    };
  }, [environment, assets, scene]);

  // Orbit (debug): a turntable camera replaces the player's as R3F's default while it's on.
  useEffect(() => {
    if (!orbit) return;
    const { fovDeg, radiusScale, minRadiusM, heightScale, speedRadPerS } = VIEWER_TUNING.orbit;
    const previous = get().camera;
    const { width, height } = get().size;
    const camera = new PerspectiveCamera(fovDeg, width / Math.max(1, height), 0.05, 500);
    set({ camera });
    let angle = 0;
    const unregister = scheduler.register({
      id: 'viewer.orbit',
      phase: 'lateUpdate',
      enabled: true,
      update: (_ctx, dt) => {
        const id = ids[live.current.focus];
        const target = id === undefined ? undefined : scene.getObjectByName(exhibitName(id));
        if (target === undefined) return;
        _box.setFromObject(target).getBoundingSphere(_sphere);
        if (_box.isEmpty()) return; // still loading
        _center.copy(_sphere.center);
        const r = Math.max(minRadiusM, _sphere.radius * radiusScale);
        angle += speedRadPerS * dt;
        camera.position.set(
          _center.x + Math.sin(angle) * r,
          _center.y + r * heightScale,
          _center.z + Math.cos(angle) * r,
        );
        camera.lookAt(_center);
      },
    });
    return () => {
      unregister();
      set({ camera: previous });
    };
  }, [orbit, get, set, scheduler, scene, ids]);

  // Controls: the debug panel, `__DS__.viewer` and the overlay line.
  useEffect(() => {
    const select = (id: string): void => {
      const i = ids.indexOf(id as AssetId); // compared against our own list
      if (i < 0) throw new Error(`[viewer] not an exhibit: ${id}`);
      setFocus(i);
    };
    const pickEnvironment = (id: string | null): void => {
      if (id !== null && !hdris.includes(id as AssetId))
        throw new Error(`[viewer] not an HDRI: ${id}`);
      setEnvironment(id as AssetId | null); // checked above
    };
    const step = (by: number): void => setFocus((f) => (f + by + ids.length) % ids.length);
    const state = () => ({
      focus: ids[live.current.focus] ?? null,
      environment: live.current.environment,
      orbit: live.current.orbit,
    });
    const summary = (id: AssetId): string => {
      const r = registry.get(id);
      const detail =
        r.type === 'model'
          ? `${r.lodTris.join('/')} tris`
          : r.type === 'texture'
            ? `${r.sizeM ?? '?'} m tile`
            : r.type;
      const c = credits.current.get(id);
      const credit = c ? ` · ${c.title}, ${c.author} (${c.license})` : '';
      return `${id} · ${detail} · ${(r.bytes / 1024).toFixed(0)} KB${credit}`;
    };
    const removers = [
      registerDebugFolder('Viewer', {
        asset: {
          kind: 'select',
          options: ids,
          get: () => ids[live.current.focus] ?? '',
          set: select,
        },
        environment: {
          kind: 'select',
          options: ['none', ...hdris],
          get: () => live.current.environment ?? 'none',
          set: (v) => pickEnvironment(v === 'none' ? null : v),
        },
        orbit: { kind: 'toggle', get: () => live.current.orbit, set: setOrbit },
        next: { kind: 'button', run: () => step(1) },
        prev: { kind: 'button', run: () => step(-1) },
      }),
      exposeDebug('viewer', {
        ids: () => ids,
        environments: () => hdris,
        focus: select,
        next: () => step(1),
        prev: () => step(-1),
        environment: pickEnvironment,
        orbit: (on: boolean) => setOrbit(on),
        state,
      }),
      exposeDebugState('viewer', state),
      registerOverlayLine('viewer', () => {
        const { orbit: orbiting, environment: env } = live.current;
        // Orbiting shows the focus; walking, the exhibit nearest the player.
        const i = orbiting
          ? live.current.focus
          : nearestExhibit(get().camera.position.x, ids.length, origin, VIEWER_TUNING.spacingM);
        const id = ids[i];
        const tail = `${orbiting ? '  · orbit' : ''}${env ? `  · env ${env}` : ''}`;
        return id === undefined ? 'viewer  (no exhibits)' : `viewer  ${summary(id)}${tail}`;
      }),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [ids, hdris, registry, get, origin]);

  return null;
}
