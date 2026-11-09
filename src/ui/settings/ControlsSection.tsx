import type { ActionId } from '@content/input/bindings';
import { en } from '@content/strings/en';
import { SETTINGS_TUNING } from '@content/tuning/settings';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useCallback } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Overrides } from './bindings-model';
import { RangeField } from './RangeField';
import { RebindTable } from './RebindTable';
import {
  fill,
  positionToSensitivity,
  SENSITIVITY_STEPS,
  sensitivityToPosition,
} from './settings-model';
import { ToggleField } from './ToggleField';

export type ControlsSectionProps = {
  readonly settings: SettingsStore;
  /** The action waiting for a key, mouse button or pad button (null: none). */
  readonly capturing: ActionId | null;
  readonly onCapture: (action: ActionId | null) => void;
};

/** A pad's d-pad moves the sensitivity slider this many of its (logarithmic) steps a press. */
const PAD_SENSITIVITY_STEPS = 4;

/**
 * Controls (ARCHITECTURE §13, GDD §11): look sensitivity (on a log scale) and inversion, raw mouse
 * input (at the next pointer lock), hold or toggle for crouch and sprint, and the bindings.
 */
export function ControlsSection({
  settings,
  capturing,
  onCapture,
}: ControlsSectionProps): ReactElement {
  const s = en.settings.controls;
  const c = useStore(
    settings,
    useShallow((st) => ({
      sensitivity: st.mouseSensitivity,
      invertY: st.invertY,
      rawMouse: st.rawMouse,
      controls: st.controls,
      bindings: st.bindings,
    })),
  );
  const update = settings.getState().update;
  const range = SETTINGS_TUNING.mouseSensitivity;
  const onBindings = useCallback(
    (patch: Overrides) => settings.getState().update({ bindings: patch }),
    [settings],
  );
  return (
    <>
      <RangeField
        label={s.sensitivity}
        min={0}
        max={SENSITIVITY_STEPS}
        step={1}
        padStep={PAD_SENSITIVITY_STEPS}
        value={sensitivityToPosition(c.sensitivity, range)}
        display={fill(s.sensitivityValue, { x: c.sensitivity.toFixed(2) })}
        onChange={(p) => update({ mouseSensitivity: positionToSensitivity(p, range) })}
      />
      <ToggleField
        label={s.invertY}
        checked={c.invertY}
        onChange={(invertY) => update({ invertY })}
      />
      <ToggleField
        label={s.rawMouse}
        hint={s.rawMouseHint}
        checked={c.rawMouse}
        onChange={(rawMouse) => update({ rawMouse })}
      />
      <ToggleField
        label={s.toggleCrouch}
        hint={s.toggleCrouchHint}
        checked={c.controls.toggleCrouch}
        onChange={(toggleCrouch) => update({ controls: { toggleCrouch } })}
      />
      <ToggleField
        label={s.toggleSprint}
        hint={s.toggleSprintHint}
        checked={c.controls.toggleSprint}
        onChange={(toggleSprint) => update({ controls: { toggleSprint } })}
      />
      <RebindTable
        overrides={c.bindings}
        capturing={capturing}
        onCapture={onCapture}
        onChange={onBindings}
      />
    </>
  );
}
