import type { ActionId } from '@content/input/bindings';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';

export type ControlsSectionProps = {
  readonly settings: SettingsStore;
  /** The action waiting for a key, mouse button or pad button (null: none). */
  readonly capturing: ActionId | null;
  readonly onCapture: (action: ActionId | null) => void;
};

/** The Controls section (P12.6 s3 fills it in). */
export function ControlsSection(_: ControlsSectionProps): ReactElement | null {
  return null;
}
