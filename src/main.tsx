import { App } from '@app/App';
import { parseFlags } from '@engine/core/flags';
import { log } from '@engine/core/log';
import { browserStorage, createSettingsStore } from '@game/stores/settings.store';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const container = document.getElementById('root');
if (!container) throw new Error('#root element missing from index.html');

const { flags, warnings } = parseFlags(window.location.search);
for (const warning of warnings) log.write('warn', 'flags', warning);

const settings = createSettingsStore(browserStorage());

createRoot(container).render(
  <StrictMode>
    <App flags={flags} settings={settings} />
  </StrictMode>,
);
