import { useFrame } from '@react-three/fiber';
import type { ReactElement } from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { color, mix, oscSine, time } from 'three/tsl';
import type { Mesh } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';

const SPIN_RAD_PER_S = 0.6;
const POSITION = [-1.5, 1.2, 0] as const;
const BOX_ARGS = [1, 1, 1] as const;

export function SpinningCube(): ReactElement {
  const ref = useRef<Mesh>(null);

  const material = useMemo(() => {
    const m = new MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.1 });
    // TSL proof: the albedo pulses teal → rust → teal over 4 s (oscSine has a 1-unit period),
    // driven by the renderer's global `time` uniform. Nothing is updated from JS.
    m.colorNode = mix(color(0x1d4e5f), color(0x9e2b25), oscSine(time.mul(0.25)));
    return m;
  }, []);
  useEffect(() => () => material.dispose(), [material]);

  // Visual spin only (not gameplay): the Phase 1 scheduler replaces ad-hoc useFrame.
  useFrame((_, delta) => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.rotation.x += delta * SPIN_RAD_PER_S;
    mesh.rotation.y += delta * SPIN_RAD_PER_S * 1.3;
  });

  return (
    <mesh ref={ref} position={POSITION} material={material} castShadow>
      <boxGeometry args={BOX_ARGS} />
    </mesh>
  );
}
