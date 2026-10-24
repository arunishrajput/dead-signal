import { App } from '@app/App';
import { parseFlags } from '@engine/core/flags';
import { log } from '@engine/core/log';
import { enableDebugHook, exposeDebug } from '@engine/debug/ds';
import { mountDebugPanel } from '@engine/debug/mount-panel';
import { browserStorage, createSettingsStore } from '@game/stores/settings.store';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const container = document.getElementById('root');
if (!container) throw new Error('#root element missing from index.html');

const { flags, warnings } = parseFlags(window.location.search);
for (const warning of warnings) log.write('warn', 'flags', warning);

// CLAUDE.md: the debug/test hook ships in dev and test builds, and in production only with ?debug.
if (import.meta.env.DEV || import.meta.env.MODE === 'test' || flags.debug) {
  enableDebugHook();
  exposeDebug('version', __APP_VERSION__);
}
if (flags.debug) {
  log.level = 'debug';
  mountDebugPanel();
}

const settings = createSettingsStore(browserStorage());

createRoot(container).render(
  <StrictMode>
    <App flags={flags} settings={settings} />
  </StrictMode>,
);
