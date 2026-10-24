// Phase 0 toolchain proof (throwaway): Phase 1 replaces it with engine/render + the real boot flow.
import type { Catalogue } from '@react-three/fiber';
import { Canvas, extend } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import type { CSSProperties, ReactElement } from 'react';
import { Suspense, useCallback, useState } from 'react';
import * as THREE from 'three/webgpu';
import { PhysicsDrop } from './PhysicsDrop';
import { SpinningCube } from './SpinningCube';

// R3F builds JSX elements from this catalogue. The cast covers a library gap: the namespace also
// exports constants and functions, which `Catalogue` (constructors only) does not model.
extend(THREE as unknown as Catalogue);

type BackendName = 'WebGPU' | 'WebGL2';

const CAMERA = { position: [0, 3, 7.5], fov: 45 } as const;
const SUN_POSITION = [4, 8, 5] as const;

const LABEL_STYLE: CSSProperties = {
  position: 'absolute',
  top: 12,
  left: 12,
  padding: '4px 8px',
  font: '12px/1.4 ui-monospace, monospace',
  color: '#d6d3c4',
  background: 'rgb(0 0 0 / 0.55)',
  pointerEvents: 'none',
};

export function ToolchainProof(): ReactElement {
  const [backend, setBackend] = useState<BackendName | null>(null);

  const createRenderer = useCallback(
    async ({ canvas }: { canvas: unknown }): Promise<THREE.WebGPURenderer> => {
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error('expected an HTMLCanvasElement');
      const forceWebGL = new URLSearchParams(window.location.search).get('renderer') === 'webgl';
      // Without forceWebGL, WebGPURenderer falls back to WebGL2 by itself when no adapter exists,
      // so the label reports the backend that actually runs, not the one requested.
      const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
      await renderer.init();
      const isWebGPU = 'isWebGPUBackend' in renderer.backend;
      document.body.dataset.backend = isWebGPU ? 'webgpu' : 'webgl';
      setBackend(isWebGPU ? 'WebGPU' : 'WebGL2');
      return renderer;
    },
    [],
  );

  const markReady = useCallback(() => {
    document.body.dataset.ready = 'true';
  }, []);

  return (
    <>
      {/* "percentage" = PCFShadowMap: R3F defaults to PCFSoftShadowMap, which WebGPURenderer dropped. */}
      <Canvas gl={createRenderer} camera={CAMERA} shadows="percentage">
        <color attach="background" args={['#0b0d10']} />
        <ambientLight intensity={0.35} />
        <directionalLight position={SUN_POSITION} intensity={2.2} castShadow />
        <SpinningCube />
        <Suspense fallback={null}>
          <Physics>
            <PhysicsDrop onReady={markReady} />
          </Physics>
        </Suspense>
      </Canvas>
      <div style={LABEL_STYLE} data-testid="backend-label">
        {backend ?? 'starting…'}
      </div>
    </>
  );
}
