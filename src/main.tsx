import { createFatalStore, installGlobalErrorHandlers } from '@app/fatal';
import { Root } from '@app/Root';
import { parseFlags } from '@engine/core/flags';
import { log } from '@engine/core/log';
import { enableDebugHook, exposeDebug } from '@engine/debug/ds';
import { mountDebugPanel } from '@engine/debug/mount-panel';
import { createIdbStorage } from '@engine/save/storage';
import { browserStorage, loadSettings, persistSettings } from '@game/save/settings-persistence';
import { createFlowStore } from '@game/stores/flow.store';
import { createPlayStores } from '@game/stores/play-stores';
import { createPlayerStatsStore } from '@game/stores/player-stats.store';
import { createSettingsStore } from '@game/stores/settings.store';
import { createSubtitlesStore } from '@game/stores/subtitles.store';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const container = document.getElementById('root');
if (!container) throw new Error('#root element missing from index.html');

// First, so nothing that fails during startup goes unreported.
const fatal = createFatalStore();
installGlobalErrorHandlers(fatal);

// A release build (`pnpm build`) is neither: there the debug hook and the debug-only URL flags
// need ?debug (CLAUDE.md, P19.1).
const devOrTestBuild = import.meta.env.DEV || import.meta.env.MODE === 'test';
const { flags, warnings } = parseFlags(window.location.search, { release: !devOrTestBuild });
for (const warning of warnings) log.write('warn', 'flags', warning);

// CLAUDE.md: the debug/test hook ships in dev and test builds, and in production only with ?debug.
if (devOrTestBuild || flags.debug) {
  enableDebugHook();
  exposeDebug('version', __APP_VERSION__);
}
if (flags.debug) {
  log.level = 'debug';
  mountDebugPanel();
}

// The app-level singletons (CONVENTIONS §3), created once here and passed down. Settings load
// from IndexedDB first (P12.3: their own key, apart from saves), so the shell starts with them.
const saveStorage = createIdbStorage();
const loaded = await loadSettings(saveStorage, browserStorage());
const settings = createSettingsStore(loaded.settings);
persistSettings(settings, saveStorage);
const flow = createFlowStore();
const stats = createPlayerStatsStore();
const subtitles = createSubtitlesStore();
const play = createPlayStores();

createRoot(container).render(
  <StrictMode>
    <Root
      flags={flags}
      settings={settings}
      flow={flow}
      stats={stats}
      subtitles={subtitles}
      play={play}
      fatal={fatal}
      saveStorage={saveStorage}
    />
  </StrictMode>,
);
