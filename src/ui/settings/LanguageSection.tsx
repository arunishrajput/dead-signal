import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';

export type LanguageSectionProps = { readonly settings: SettingsStore };

/** The Language section (P12.6 s2 fills it in). */
export function LanguageSection(_: LanguageSectionProps): ReactElement | null {
  return null;
}
