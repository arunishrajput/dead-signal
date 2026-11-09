import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import type { HeavyApply } from './useHeavyApply';

export type GraphicsSectionProps = { readonly settings: SettingsStore; readonly heavy: HeavyApply };

/** The Graphics section (P12.6 s2 fills it in). */
export function GraphicsSection(_: GraphicsSectionProps): ReactElement | null {
  return null;
}
