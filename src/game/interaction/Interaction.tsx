import { INTERACTION_TUNING } from '@content/tuning/interaction';
import { useScheduler } from '@engine/core/scheduler-react';
import type { GameInput } from '@game/input/game-input';
import type { InteractionStore } from '@game/stores/interaction.store';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useState } from 'react';
import { createFocusHint } from './hint';
import { registerInteraction } from './interaction.system';
import type { InteractableRegistry } from './registry';

export type InteractionProps = {
  readonly registry: InteractableRegistry;
  readonly input: GameInput;
  readonly store: InteractionStore;
};

/**
 * Focus, use and the focus hint (P11.1) for whatever the level registers in `registry`. Inside the
 * physics provider (the rays) and the Canvas (the camera, the hint's meshes).
 */
export function Interaction({ registry, input, store }: InteractionProps): null {
  const scheduler = useScheduler();
  const { world, rapier } = useRapier();
  const scene = useThree((s) => s.scene);
  // The player's camera, pinned at mount (ARCHITECTURE §18).
  const [camera] = useState(useThree((s) => s.camera));
  useEffect(() => {
    const hint = createFocusHint(INTERACTION_TUNING.hint);
    scene.add(hint.root);
    const remove = registerInteraction(scheduler, {
      registry,
      world,
      rapier,
      camera,
      input,
      store,
      hint,
    });
    return () => {
      remove();
      hint.dispose();
    };
  }, [scheduler, registry, world, rapier, scene, camera, input, store]);
  return null;
}
