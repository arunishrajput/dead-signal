import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';

export type AudioSectionProps = { readonly settings: SettingsStore };

/** The Audio section (P12.6 s2 fills it in). */
export function AudioSection(_: AudioSectionProps): ReactElement | null {
  return null;
}
