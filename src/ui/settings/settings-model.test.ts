import { en } from '@content/strings/en';
import { SETTINGS_TUNING } from '@content/tuning/settings';
import { defaultSettings, SettingsSchema } from '@game/stores/settings.store';
import { describe, expect, it } from 'vitest';
import {
  fillPercent,
  gainToPercent,
  LANGUAGES,
  percentToGain,
  positionToSensitivity,
  QUALITY_OPTIONS,
  RENDERER_OPTIONS,
  SECTIONS,
  SENSITIVITY_STEPS,
  SUBTITLE_SIZES,
  sensitivityToPosition,
  stepSection,
  VOLUMES,
} from './settings-model';

const range = SETTINGS_TUNING.mouseSensitivity;

describe('volume percent', () => {
  it('maps gains to whole percents and back', () => {
    expect(gainToPercent(0.8)).toBe(80);
    expect(gainToPercent(0.004)).toBe(0);
    expect(percentToGain(35)).toBe(0.35);
    for (let p = 0; p <= 100; p++) expect(gainToPercent(percentToGain(p))).toBe(p);
  });

  it('clamps out-of-range values', () => {
    expect(gainToPercent(1.4)).toBe(100);
    expect(gainToPercent(-1)).toBe(0);
    expect(percentToGain(250)).toBe(1);
    expect(percentToGain(-3)).toBe(0);
  });

  it('writes gains the settings schema keeps as they are', () => {
    for (const p of [0, 1, 35, 80, 100]) {
      const parsed = SettingsSchema.parse({ volume: { master: percentToGain(p) } });
      expect(parsed.volume.master).toBe(p / 100);
    }
  });
});

describe('mouse sensitivity slider', () => {
  it('spans the tuning range end to end', () => {
    expect(positionToSensitivity(0, range)).toBe(range.min);
    expect(positionToSensitivity(SENSITIVITY_STEPS, range)).toBe(range.max);
    expect(sensitivityToPosition(range.min, range)).toBe(0);
    expect(sensitivityToPosition(range.max, range)).toBe(SENSITIVITY_STEPS);
  });

  it('is logarithmic: the default sits past the middle, low values get fine steps', () => {
    const atDefault = sensitivityToPosition(range.default, range);
    expect(atDefault).toBeGreaterThan(SENSITIVITY_STEPS / 2);
    expect(positionToSensitivity(atDefault, range)).toBeCloseTo(range.default, 1);
    const lowStep = positionToSensitivity(1, range) - positionToSensitivity(0, range);
    const highStep =
      positionToSensitivity(SENSITIVITY_STEPS, range) -
      positionToSensitivity(SENSITIVITY_STEPS - 1, range);
    expect(lowStep).toBeLessThan(highStep);
  });

  it('round-trips every position to itself', () => {
    for (let p = 0; p <= SENSITIVITY_STEPS; p++) {
      expect(sensitivityToPosition(positionToSensitivity(p, range), range)).toBe(p);
    }
  });

  it('clamps out-of-range input', () => {
    expect(positionToSensitivity(-5, range)).toBe(range.min);
    expect(sensitivityToPosition(99, range)).toBe(SENSITIVITY_STEPS);
  });
});

describe('fillPercent', () => {
  it('is where the value sits between the bounds', () => {
    expect(fillPercent(75, 60, 100)).toBe('37.5%');
    expect(fillPercent(60, 60, 100)).toBe('0%');
    expect(fillPercent(120, 60, 100)).toBe('100%');
    expect(fillPercent(1, 1, 1)).toBe('0%');
  });
});

describe('sections', () => {
  it('step round the index both ways', () => {
    expect(stepSection('graphics', 1)).toBe('audio');
    expect(stepSection('graphics', -1)).toBe('language');
    expect(stepSection('language', 1)).toBe('graphics');
    expect(stepSection('audio', 2 * SECTIONS.length)).toBe('audio');
  });

  it('each have a title', () => {
    for (const k of SECTIONS) expect(en.settings.sections[k]).toBeTruthy();
  });
});

describe('option lists', () => {
  it('cover every value the schema accepts, each with a label', () => {
    const d = defaultSettings();
    expect(QUALITY_OPTIONS).toContain(d.quality);
    for (const q of QUALITY_OPTIONS) {
      expect(SettingsSchema.parse({ quality: q }).quality).toBe(q);
      expect(en.settings.graphics.qualityOptions[q]).toBeTruthy();
    }
    for (const r of RENDERER_OPTIONS) {
      expect(SettingsSchema.parse({ renderer: r }).renderer).toBe(r);
      expect(en.settings.graphics.rendererOptions[r]).toBeTruthy();
    }
    for (const size of SUBTITLE_SIZES) {
      expect(SettingsSchema.parse({ subtitles: { size } }).subtitles.size).toBe(size);
    }
    for (const l of LANGUAGES) expect(SettingsSchema.parse({ language: l }).language).toBe(l);
    expect([...VOLUMES].sort()).toEqual(Object.keys(d.volume).sort());
  });
});
