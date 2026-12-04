import { en } from '@content/strings/en';
import { SETTINGS_TUNING } from '@content/tuning/settings';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { ActionField } from './ActionField';
import { RangeField } from './RangeField';
import { SelectField } from './SelectField';
import styles from './SettingsFields.module.css';
import { FRAME_RATE_OPTIONS, fill, QUALITY_OPTIONS, RENDERER_OPTIONS } from './settings-model';
import { ToggleField } from './ToggleField';
import type { HeavyApply } from './useHeavyApply';

export type GraphicsSectionProps = {
  readonly settings: SettingsStore;
  /** Tier switches and the benchmark rerun go through it ("Applying…" while shaders rebuild). */
  readonly heavy: HeavyApply;
};

/**
 * Graphics (ARCHITECTURE §9.5): the quality tier (or Auto, and what Auto measured), the renderer
 * for the next start, motion blur, dynamic resolution, the frame rate, the benchmark and the field
 * of view.
 */
export function GraphicsSection({ settings, heavy }: GraphicsSectionProps): ReactElement {
  const s = en.settings.graphics;
  const g = useStore(
    settings,
    useShallow((st) => ({
      quality: st.quality,
      benchmarkTier: st.benchmarkTier,
      renderer: st.renderer,
      motionBlur: st.motionBlur,
      reduceMotion: st.accessibility.reduceMotion,
      dynamicResolution: st.dynamicResolution,
      frameRate: st.frameRate,
      fovDeg: st.fovDeg,
    })),
  );
  const update = settings.getState().update;
  const quality = heavy.pendingQuality ?? g.quality;
  const autoHint =
    quality !== 'auto'
      ? undefined
      : g.benchmarkTier
        ? fill(s.autoMeasured, { tier: s.qualityOptions[g.benchmarkTier] })
        : s.autoUnmeasured;
  const fov = SETTINGS_TUNING.fovDeg;
  return (
    <>
      <SelectField
        label={s.quality}
        hint={autoHint}
        value={quality}
        options={QUALITY_OPTIONS}
        labels={s.qualityOptions}
        onChange={(q) => heavy.run(() => update({ quality: q }), q)}
      >
        <p className={styles.applying} role="status" data-applying={heavy.applying}>
          {heavy.applying ? s.applying : ''}
        </p>
      </SelectField>
      <SelectField
        label={s.renderer}
        hint={s.rendererHint}
        value={g.renderer}
        options={RENDERER_OPTIONS}
        labels={s.rendererOptions}
        onChange={(renderer) => update({ renderer })}
      />
      <ToggleField
        label={s.motionBlur}
        hint={g.reduceMotion ? s.motionBlurReduced : s.motionBlurHint}
        checked={g.motionBlur}
        disabled={g.reduceMotion}
        onChange={(motionBlur) => update({ motionBlur })}
      />
      <ToggleField
        label={s.dynamicResolution}
        hint={s.dynamicResolutionHint}
        checked={g.dynamicResolution}
        onChange={(dynamicResolution) => update({ dynamicResolution })}
      />
      <SelectField
        label={s.frameRate}
        hint={s.frameRateHint}
        value={g.frameRate}
        options={FRAME_RATE_OPTIONS}
        labels={s.frameRateOptions}
        onChange={(frameRate) => update({ frameRate })}
      />
      <ActionField
        label={s.benchmark}
        hint={g.benchmarkTier ? s.benchmarkHint : s.benchmarkPending}
        action={s.benchmarkRun}
        disabled={g.benchmarkTier === null}
        onClick={() => heavy.run(() => update({ benchmarkTier: null }))}
      />
      <RangeField
        label={s.fov}
        min={fov.min}
        max={fov.max}
        step={1}
        padStep={2}
        value={Math.round(g.fovDeg)}
        display={fill(s.fovValue, { deg: Math.round(g.fovDeg) })}
        onChange={(fovDeg) => update({ fovDeg })}
      />
    </>
  );
}
