import { log } from '@engine/core/log';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/** An unrecoverable error, as the fatal screen shows it. */
export type Fatal = {
  readonly source: string;
  readonly message: string;
  readonly stack: string | undefined;
};

export type FatalState = {
  readonly fatal: Fatal | null;
  /** The first report wins; later ones are only logged (they're usually fallout from the first). */
  report(error: unknown, source: string): void;
};

export type FatalStore = StoreApi<FatalState>;

/** A readable message and stack from anything that was thrown. Pure. */
export function describeError(error: unknown): { message: string; stack: string | undefined } {
  if (error instanceof Error) return { message: error.message || error.name, stack: error.stack };
  if (typeof error === 'string') return { message: error, stack: undefined };
  try {
    return { message: JSON.stringify(error) ?? String(error), stack: undefined };
  } catch {
    return { message: String(error), stack: undefined };
  }
}

const fatalLog = log.logger('fatal');

export function createFatalStore(): FatalStore {
  return createStore<FatalState>()((set, get) => ({
    fatal: null,
    report: (error, source) => {
      const { message, stack } = describeError(error);
      fatalLog.error(`${source}: ${message}`, error);
      if (get().fatal) return;
      set({ fatal: { source, message, stack } });
    },
  }));
}

/** Browser noise that fires `window.onerror` without being a real failure. */
const BENIGN_ERRORS = [/ResizeObserver loop/];

/**
 * Routes uncaught errors and unhandled rejections to the fatal screen (PRD §6.3: none are
 * expected in normal play, so any of them is a bug worth surfacing loudly).
 */
export function installGlobalErrorHandlers(fatal: FatalStore): () => void {
  const onError = (event: ErrorEvent): void => {
    if (BENIGN_ERRORS.some((re) => re.test(event.message))) return;
    fatal.getState().report(event.error ?? event.message, 'uncaught error');
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    fatal.getState().report(event.reason, 'unhandled rejection');
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
