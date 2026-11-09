import type { SaveSlotId } from '@content/tuning/save';
import type { SaveManager } from '@engine/save/manager';
import { PauseMenu } from '@ui/pause/PauseMenu';
import type { ReactElement } from 'react';

type PauseScreenProps = {
  readonly onResume: () => void;
  readonly onSettings: () => void;
  readonly onLoad: (slot: SaveSlotId) => void;
  readonly onQuit: () => void;
  readonly saves: SaveManager;
  readonly reduceMotion: boolean;
};

/** The pause (P12.7, GDD §11): static over the frozen frame and the radio's dial as the menu. */
export function PauseScreen(props: PauseScreenProps): ReactElement {
  return <PauseMenu {...props} />;
}
