import { log } from '@engine/core/log';
import { createRoot } from 'react-dom/client';

/**
 * Mounts the leva debug panel (`?debug`) in its own React root, outside the app's StrictMode:
 * leva 0.10's folder toggle pins its wrapper height on the second (StrictMode) effect run and only
 * releases it on a CSS transition that never fires, which clipped folders registered later.
 * The panel reads the module-level control registry, so it needs nothing from the game's tree.
 * leva loads lazily, in its own chunk.
 */
export function mountDebugPanel(): () => void {
  const container = document.createElement('div');
  container.dataset.testid = 'debug-panel';
  document.body.appendChild(container);
  const root = createRoot(container);
  let disposed = false;
  import('./DebugPanel').then(
    ({ DebugPanel }) => {
      if (!disposed) root.render(<DebugPanel />);
    },
    (error: unknown) => log.write('warn', 'debug', 'debug panel failed to load', error),
  );
  return () => {
    disposed = true;
    root.unmount();
    container.remove();
  };
}
