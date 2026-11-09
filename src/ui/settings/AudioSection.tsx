import { en } from '@content/strings/en';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import { RangeField } from './RangeField';
import { fill, gainToPercent, percentToGain, VOLUMES } from './settings-model';

export type AudioSectionProps = { readonly settings: SettingsStore };

/** A pad's d-pad moves a volume this many percent a press. */
const PAD_PERCENT = 5;

/** Audio (ARCHITECTURE §16): the master and the four buses, 0–100 %, eased by the engine. */
export function AudioSection({ settings }: AudioSectionProps): ReactElement {
  const s = en.settings.audio;
  const volume = useStore(settings, (st) => st.volume);
  return (
    <>
      {VOLUMES.map((bus) => {
        const pct = gainToPercent(volume[bus]);
        return (
          <RangeField
            key={bus}
            label={s[bus]}
            min={0}
            max={100}
            step={1}
            padStep={PAD_PERCENT}
            value={pct}
            display={fill(s.percent, { pct })}
            onChange={(p) => settings.getState().update({ volume: { [bus]: percentToGain(p) } })}
          />
        );
      })}
    </>
  );
}
