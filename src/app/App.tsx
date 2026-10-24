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
import type { DeviceLoss } from '@engine/render/renderer';
import { GameRoot } from '@game/GameRoot';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DeviceLostScreen } from './screens/DeviceLostScreen';
import { UnsupportedScreen } from './screens/UnsupportedScreen';

/** ARCHITECTURE §5.2: after a device loss, recreate the renderer this many times, then give up. */
const MAX_RENDERER_RECREATES = 1;

const renderLog = log.logger('render');

const QUALITY_OPTIONS = ['auto', ...QUALITY_TIERS] as const;
const isQualityOption = (value: string): value is (typeof QUALITY_OPTIONS)[number] =>
  (QUALITY_OPTIONS as readonly string[]).includes(value);

type Stage =
  | { readonly kind: 'detecting' }
  | { readonly kind: 'unsupported'; readonly missing: readonly MissingCapability[] }
  | {
      readonly kind: 'running';
      readonly backend: Backend;
      readonly quality: QualityStore;
      /** The hardware guess, kept to re-resolve the tier when the setting changes. */
      readonly detectedTier: QualityTier;
    }
  | { readonly kind: 'device-lost' };

type AppProps = {
  readonly flags: Flags;
  readonly settings: SettingsStore;
};

export function App({ flags, settings }: AppProps): ReactElement | null {
  const [stage, setStage] = useState<Stage>({ kind: 'detecting' });
  // Bumping the generation remounts GameRoot, which creates a fresh renderer.
  const [rendererGeneration, setRendererGeneration] = useState(0);
  const losses = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void detectCapabilities().then((caps) => {
      if (cancelled) return;
      const { renderer, quality } = settings.getState();
      const choice = selectBackend({ flag: flags.renderer, setting: renderer, caps });
      if (!choice.ok) {
        setStage({ kind: 'unsupported', missing: choice.missing });
        return;
      }
      if (choice.fellBack) {
        renderLog.warn(`${choice.source} renderer unavailable; using ${choice.backend}`);
      }
      const detectedTier = detectQualityTier(caps);
      const tier = resolveQualityTier({
        flag: flags.quality,
        setting: quality,
        detected: detectedTier,
      });
      renderLog.info(`backend ${choice.backend} (${choice.source}), quality ${tier}`);
      setStage({
        kind: 'running',
        backend: choice.backend,
        quality: createQualityStore(tier),
        detectedTier,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [flags.renderer, flags.quality, settings]);

  // The quality setting applies at runtime: re-resolve the tier whenever it changes.
  const quality = stage.kind === 'running' ? stage.quality : null;
  const detectedTier = stage.kind === 'running' ? stage.detectedTier : null;
  useEffect(() => {
    if (!quality || !detectedTier) return;
    const resolve = (setting: QualityTier | 'auto'): QualityTier =>
      resolveQualityTier({ flag: flags.quality, setting, detected: detectedTier });
    const unsubscribe = settings.subscribe((s) => quality.getState().setTier(resolve(s.quality)));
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

  const onDeviceLost = useCallback((loss: DeviceLoss) => {
    losses.current += 1;
    renderLog.warn(`${loss.api} device lost (${losses.current}): ${loss.message}`);
    if (losses.current <= MAX_RENDERER_RECREATES) setRendererGeneration((g) => g + 1);
    else setStage({ kind: 'device-lost' });
  }, []);

  switch (stage.kind) {
    case 'detecting':
      return null;
    case 'unsupported':
      return <UnsupportedScreen missing={stage.missing} />;
    case 'device-lost':
      return <DeviceLostScreen />;
    case 'running':
      return (
        <GameRoot
          key={rendererGeneration}
          backend={stage.backend}
          quality={stage.quality}
          debug={flags.debug}
          onDeviceLost={onDeviceLost}
        />
      );
  }
}
