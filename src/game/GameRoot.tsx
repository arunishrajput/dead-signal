import { createScheduler } from '@engine/core/scheduler';
import { SchedulerContext, SchedulerDriver } from '@engine/core/scheduler-react';
import { DebugTools } from '@engine/debug/DebugTools';
import type { Backend } from '@engine/render/backend';
import { PostRenderer } from '@engine/render/PostRenderer';
import type { QualityStore } from '@engine/render/quality';
import { effectivePixelRatio } from '@engine/render/quality';
import type { DeviceLoss } from '@engine/render/renderer';
import { activeBackend, createRenderer } from '@engine/render/renderer';
import { useDevicePixelRatio } from '@engine/render/useDevicePixelRatio';
import type { Catalogue } from '@react-three/fiber';
import { Canvas, extend } from '@react-three/fiber';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three/webgpu';
import { useStore } from 'zustand';
import { DemoScene } from './demo/DemoScene';
import { createGamePostEffects, POST_EXPOSURE } from './render/post';

// R3F builds JSX elements from this catalogue. The cast covers a library gap: the namespace also
// exports constants and functions, which `Catalogue` (constructors only) does not model.
extend(THREE as unknown as Catalogue);

const CAMERA = { position: [0, 3, 7.5], fov: 45 } as const;

type GameRootProps = {
  readonly backend: Backend;
  readonly quality: QualityStore;
  /** `?debug`: profiling and overlays. */
  readonly debug: boolean;
  /** Must be stable: R3F creates the renderer once per mount and ignores later `gl` changes. */
  readonly onDeviceLost: (loss: DeviceLoss) => void;
};

/** The R3F scene of a running game. Remount it (new `key`) to get a fresh renderer. */
export function GameRoot({ backend, quality, debug, onDeviceLost }: GameRootProps): ReactElement {
  const [scheduler] = useState(createScheduler);
  // Systems unregister themselves on unmount; this only catches stragglers.
  useEffect(() => () => scheduler.clear(), [scheduler]);

  // The Canvas `dpr` prop is the one source of the pixel ratio: R3F re-applies it on every Canvas
  // render and on display changes, so setting the renderer's ratio directly would be overwritten.
  const qualitySettings = useStore(quality, (s) => s.settings);
  const dpr = effectivePixelRatio(useDevicePixelRatio(), qualitySettings);

  const postEffects = useMemo(createGamePostEffects, []);

  const gl = useCallback(
    // `unknown`: R3F's prop type uses a different `OffscreenCanvas` declaration than the DOM lib's.
    async ({ canvas }: { readonly canvas: unknown }): Promise<THREE.WebGPURenderer> => {
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error('expected an HTMLCanvasElement');
      const renderer = await createRenderer(canvas, { backend, antialias: false, onDeviceLost });
      // Read by the current smoke spec; P1.10 moves it to __DS__.renderer().
      document.body.dataset.backend = activeBackend(renderer);
      return renderer;
    },
    [backend, onDeviceLost],
  );

  return (
    // "percentage" = PCFShadowMap: R3F defaults to PCFSoftShadowMap, which WebGPURenderer dropped.
    // `flat` = NoToneMapping on the renderer: the post pipeline applies AgX itself.
    <Canvas gl={gl} dpr={dpr} camera={CAMERA} shadows="percentage" flat>
      <SchedulerContext value={scheduler}>
        <SchedulerDriver scheduler={scheduler} />
        <PostRenderer effects={postEffects} quality={quality} exposure={POST_EXPOSURE} />
        <DebugTools overlay={debug} />
        <DemoScene />
      </SchedulerContext>
    </Canvas>
  );
}
