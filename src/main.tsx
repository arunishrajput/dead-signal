import { App } from '@app/App';
import { parseFlags } from '@engine/core/flags';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const container = document.getElementById('root');
if (!container) throw new Error('#root element missing from index.html');

const { flags, warnings } = parseFlags(window.location.search);
for (const warning of warnings) console.warn(`[flags] ${warning}`);

createRoot(container).render(
  <StrictMode>
    <App flags={flags} />
  </StrictMode>,
);
