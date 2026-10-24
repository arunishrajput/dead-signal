import { createScheduler } from '@engine/core/scheduler';
import { SchedulerContext, SchedulerDriver } from '@engine/core/scheduler-react';
import type { Backend } from '@engine/render/backend';
import type { DeviceLoss } from '@engine/render/renderer';
import { activeBackend, createRenderer } from '@engine/render/renderer';
import { SceneRenderer } from '@engine/render/SceneRenderer';
import type { Catalogue } from '@react-three/fiber';
import { Canvas, extend } from '@react-three/fiber';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useState } from 'react';
import * as THREE from 'three/webgpu';
import { DemoScene } from './demo/DemoScene';

// R3F builds JSX elements from this catalogue. The cast covers a library gap: the namespace also
// exports constants and functions, which `Catalogue` (constructors only) does not model.
extend(THREE as unknown as Catalogue);

const CAMERA = { position: [0, 3, 7.5], fov: 45 } as const;

type GameRootProps = {
  readonly backend: Backend;
  /** Must be stable: R3F creates the renderer once per mount and ignores later `gl` changes. */
  readonly onDeviceLost: (loss: DeviceLoss) => void;
};

/** The R3F scene of a running game. Remount it (new `key`) to get a fresh renderer. */
export function GameRoot({ backend, onDeviceLost }: GameRootProps): ReactElement {
  const [scheduler] = useState(createScheduler);
  // Systems unregister themselves on unmount; this only catches stragglers.
  useEffect(() => () => scheduler.clear(), [scheduler]);

  const gl = useCallback(
    // `unknown`: R3F's prop type uses a different `OffscreenCanvas` declaration than the DOM lib's.
    async ({ canvas }: { readonly canvas: unknown }): Promise<THREE.WebGPURenderer> => {
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error('expected an HTMLCanvasElement');
      const renderer = await createRenderer(canvas, { backend, antialias: true, onDeviceLost });
      // Placeholder for `__DS__.renderer()` (P1.8); the E2E smoke spec reads it.
      document.body.dataset.backend = activeBackend(renderer);
      return renderer;
    },
    [backend, onDeviceLost],
  );

  return (
    // "percentage" = PCFShadowMap: R3F defaults to PCFSoftShadowMap, which WebGPURenderer dropped.
    <Canvas gl={gl} camera={CAMERA} shadows="percentage">
      <SchedulerContext value={scheduler}>
        <SchedulerDriver scheduler={scheduler} />
        <SceneRenderer />
        <DemoScene />
      </SchedulerContext>
    </Canvas>
  );
}
