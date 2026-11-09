import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';

export type AccessibilitySectionProps = { readonly settings: SettingsStore };

/** The Accessibility section (P12.6 s2 fills it in). */
export function AccessibilitySection(_: AccessibilitySectionProps): ReactElement | null {
  return null;
}
