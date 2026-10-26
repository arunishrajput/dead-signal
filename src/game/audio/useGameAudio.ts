import type { FlowStore } from '@game/stores/flow.store';
import type { SettingsStore } from '@game/stores/settings.store';
import { useEffect, useState } from 'react';
import type { GameAudio } from './game-audio';
import { createGameAudio } from './game-audio';

/**
 * The game's audio for as long as the component is mounted: created in an effect (StrictMode's
 * double mount closes the first context) and disposed on unmount. Null until created, and when
 * Web Audio is unavailable.
 */
export function useGameAudio(settings: SettingsStore, flow: FlowStore): GameAudio | null {
  const [audio, setAudio] = useState<GameAudio | null>(null);
  useEffect(() => {
    const created = createGameAudio({ settings, flow });
    setAudio(created);
    return () => {
      created?.dispose();
      setAudio(null);
    };
  }, [settings, flow]);
  return audio;
}
