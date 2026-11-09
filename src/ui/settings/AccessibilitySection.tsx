import { en } from '@content/strings/en';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { SelectField } from './SelectField';
import { SUBTITLE_SIZES } from './settings-model';
import { ToggleField } from './ToggleField';

export type AccessibilitySectionProps = { readonly settings: SettingsStore };

/**
 * Accessibility (GDD §11, PRD §6.5): subtitles, reduce motion, photosensitivity, colour-blind-safe
 * glyphs, mouse smoothing, gentle mode (stored now; the creatures read it from P13) and prompts.
 * The hold/toggle choices and remapping live under Controls.
 */
export function AccessibilitySection({ settings }: AccessibilitySectionProps): ReactElement {
  const s = en.settings.accessibility;
  const a = useStore(
    settings,
    useShallow((st) => ({
      subtitles: st.subtitles,
      access: st.accessibility,
      prompts: st.prompts,
    })),
  );
  const update = settings.getState().update;
  const sub = (patch: Partial<typeof a.subtitles>): void => update({ subtitles: patch });
  const acc = (patch: Partial<typeof a.access>): void => update({ accessibility: patch });
  return (
    <>
      <ToggleField
        label={s.subtitles}
        checked={a.subtitles.enabled}
        onChange={(enabled) => sub({ enabled })}
      />
      <SelectField
        label={s.subtitleSize}
        value={a.subtitles.size}
        options={SUBTITLE_SIZES}
        labels={s.sizes}
        onChange={(size) => sub({ size })}
      />
      <ToggleField
        label={s.subtitleBackground}
        checked={a.subtitles.background}
        onChange={(background) => sub({ background })}
      />
      <ToggleField
        label={s.reduceMotion}
        hint={s.reduceMotionHint}
        checked={a.access.reduceMotion}
        onChange={(reduceMotion) => acc({ reduceMotion })}
      />
      <ToggleField
        label={s.photosensitivity}
        hint={s.photosensitivityHint}
        checked={a.access.photosensitivity}
        onChange={(photosensitivity) => acc({ photosensitivity })}
      />
      <ToggleField
        label={s.colorBlindGlyphs}
        hint={s.colorBlindGlyphsHint}
        checked={a.access.colorBlindGlyphs}
        onChange={(colorBlindGlyphs) => acc({ colorBlindGlyphs })}
      />
      <ToggleField
        label={s.mouseSmoothing}
        checked={a.access.mouseSmoothing}
        onChange={(mouseSmoothing) => acc({ mouseSmoothing })}
      />
      <ToggleField
        label={s.gentle}
        hint={s.gentleHint}
        checked={a.access.gentle}
        onChange={(gentle) => acc({ gentle })}
      />
      <ToggleField
        label={s.prompts}
        hint={s.promptsHint}
        checked={a.prompts}
        onChange={(prompts) => update({ prompts })}
      />
    </>
  );
}
