import type { Flags } from '@engine/core/flags';
import { log } from '@engine/core/log';
import type { Backend, MissingCapability } from '@engine/render/backend';
import { selectBackend } from '@engine/render/backend';
import { detectCapabilities } from '@engine/render/capabilities';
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

type Stage =
  | { readonly kind: 'detecting' }
  | { readonly kind: 'unsupported'; readonly missing: readonly MissingCapability[] }
  | { readonly kind: 'running'; readonly backend: Backend }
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
      const setting = settings.getState().renderer;
      const choice = selectBackend({ flag: flags.renderer, setting, caps });
      if (!choice.ok) {
        setStage({ kind: 'unsupported', missing: choice.missing });
        return;
      }
      if (choice.fellBack) {
        renderLog.warn(`${choice.source} renderer unavailable; using ${choice.backend}`);
      }
      setStage({ kind: 'running', backend: choice.backend });
    });
    return () => {
      cancelled = true;
    };
  }, [flags.renderer, settings]);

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
        <GameRoot key={rendererGeneration} backend={stage.backend} onDeviceLost={onDeviceLost} />
      );
  }
}
