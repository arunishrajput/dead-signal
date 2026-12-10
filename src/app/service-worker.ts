import { log } from '@engine/core/log';

/**
 * The offline cache (P19.4, ADR-0026): `sw.js`, written by the build
 * (`scripts/build/service-worker.ts`). It's registered only once play has begun, so a first visit
 * loads exactly as it would without it (nothing competes with the first load, and PRD §6.2's
 * numbers keep their meaning); then it caches the shell and fills in every asset. On later visits
 * it serves the game, and a new version it finds waits until the title's offer is taken.
 * Nothing here runs in dev (there's no `sw.js`, and a worker would fight HMR).
 */
export type UpdateHandle = {
  /** Lets the waiting version take over, then reloads into it (saves are untouched). */
  readonly apply: () => void;
};

type OnUpdate = (update: UpdateHandle) => void;

const supported = (): boolean => !import.meta.env.DEV && 'serviceWorker' in navigator;

/** Offers a version that's installed and waiting, now or once one finishes installing. */
function watch(registration: ServiceWorkerRegistration, onUpdate: OnUpdate): void {
  const container = navigator.serviceWorker;
  const offer = (worker: ServiceWorker): void =>
    onUpdate({
      apply: () => {
        container.addEventListener('controllerchange', () => window.location.reload(), {
          once: true,
        });
        worker.postMessage({ type: 'skip-waiting' });
      },
    });
  // Installed while a worker controls the page: an update (a first install has no controller).
  const track = (worker: ServiceWorker): void =>
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && container.controller) offer(worker);
    });
  if (registration.waiting && container.controller) offer(registration.waiting);
  // The browser's check after this navigation may have found one already.
  else if (registration.installing) track(registration.installing);
  registration.addEventListener('updatefound', () => {
    if (registration.installing) track(registration.installing);
  });
}

const quiet = (error: unknown): void => log.write('info', 'sw', 'no offline cache', error);

/** At startup: watches the worker an earlier visit installed (the browser checks it for updates). */
export function watchServiceWorker(onUpdate: OnUpdate): void {
  if (!supported()) return;
  navigator.serviceWorker.getRegistration().then((registration) => {
    if (registration) watch(registration, onUpdate);
  }, quiet);
}

/**
 * Once play has begun: registers the worker (a no-op after the first visit) and asks it for the
 * rest of the game's assets, so every place works offline, not only those visited.
 */
export function installServiceWorker(onUpdate: OnUpdate): void {
  if (!supported()) return;
  const container = navigator.serviceWorker;
  container.register(`${import.meta.env.BASE_URL}sw.js`).then(
    (registration: ServiceWorkerRegistration | undefined) => {
      // Playwright's `serviceWorkers: 'block'` resolves with nothing rather than rejecting.
      if (!registration) return;
      watch(registration, onUpdate);
      container.ready.then((ready) => ready.active?.postMessage({ type: 'cache-all' }), quiet);
    },
    // A private window, a blocked worker, an old browser: the game runs without the cache.
    quiet,
  );
}
