import type { Flags } from '@engine/core/flags';
import { log } from '@engine/core/log';
import { exposeDebug } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import type { Backend, MissingCapability } from '@engine/render/backend';
import { selectBackend } from '@engine/render/backend';
import { detectCapabilities } from '@engine/render/capabilities';
import type { QualityStore, QualityTier } from '@engine/render/quality';
import {
  createQualityStore,
  detectQualityTier,
  QUALITY_TIERS,
  resolveQualityTier,
} from '@engine/render/quality';
import type { SettingsStore } from '@game/stores/settings.store';
import { useEffect, useState } from 'react';

const renderLog = log.logger('render');

const QUALITY_OPTIONS = ['auto', ...QUALITY_TIERS] as const;
const isQualityOption = (value: string): value is (typeof QUALITY_OPTIONS)[number] =>
  (QUALITY_OPTIONS as readonly string[]).includes(value);

export type RenderSetup =
  | { readonly kind: 'detecting' }
  | { readonly kind: 'unsupported'; readonly missing: readonly MissingCapability[] }
  | {
      readonly kind: 'ready';
      readonly backend: Backend;
      readonly quality: QualityStore;
      /**
       * The hardware guess, kept to re-resolve the tier when the setting changes (the benchmark's
       * tier, once it has run, wins over it; P8.4).
       */
      readonly detectedTier: QualityTier;
    };

/**
 * Boot-time capability detection, backend choice (§5.2) and the active quality tier (§9.5),
 * which follows the quality setting at runtime.
 */
export function useRenderSetup(flags: Flags, settings: SettingsStore): RenderSetup {
  const [setup, setSetup] = useState<RenderSetup>({ kind: 'detecting' });

  useEffect(() => {
    let cancelled = false;
    void detectCapabilities().then((caps) => {
      if (cancelled) return;
      const { renderer, quality, benchmarkTier } = settings.getState();
      const choice = selectBackend({ flag: flags.renderer, setting: renderer, caps });
      if (!choice.ok) {
        setSetup({ kind: 'unsupported', missing: choice.missing });
        return;
      }
      if (choice.fellBack) {
        renderLog.warn(`${choice.source} renderer unavailable; using ${choice.backend}`);
      }
      const detectedTier = detectQualityTier(caps);
      // The first-run benchmark's verdict, once it has run (P8.4), else the hardware guess.
      const tier = resolveQualityTier({
        flag: flags.quality,
        setting: quality,
        detected: benchmarkTier ?? detectedTier,
      });
      renderLog.info(`backend ${choice.backend} (${choice.source}), quality ${tier}`);
      setSetup({
        kind: 'ready',
        backend: choice.backend,
        quality: createQualityStore(tier),
        detectedTier,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [flags.renderer, flags.quality, settings]);

  const quality = setup.kind === 'ready' ? setup.quality : null;
  const detectedTier = setup.kind === 'ready' ? setup.detectedTier : null;
  useEffect(() => {
    if (!quality || !detectedTier) return;
    const resolve = (setting: QualityTier | 'auto', benchmark: QualityTier | null): QualityTier =>
      resolveQualityTier({ flag: flags.quality, setting, detected: benchmark ?? detectedTier });
    const unsubscribe = settings.subscribe((s) =>
      quality.getState().setTier(resolve(s.quality, s.benchmarkTier)),
    );
    const set = (tier: QualityTier | 'auto'): void => settings.getState().update({ quality: tier });
    const unexpose = exposeDebug('quality', { tier: () => quality.getState().settings.tier, set });
    const unregisterFolder = registerDebugFolder('Quality', {
      tier: {
        kind: 'select',
        options: QUALITY_OPTIONS,
        get: () => settings.getState().quality,
        set: (value) => {
          if (isQualityOption(value)) set(value);
        },
      },
    });
    return () => {
      unregisterFolder();
      unsubscribe();
      unexpose();
    };
  }, [quality, detectedTier, flags.quality, settings]);

  return setup;
}
