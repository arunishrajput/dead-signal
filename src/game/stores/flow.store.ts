import { log } from '@engine/core/log';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';
import type { Flow, FlowAction } from './flow';
import { INITIAL_FLOW, transition } from './flow';

export type FlowStoreState = Flow & {
  /** Applies `action` if the current state allows it. Returns whether it did. */
  send(action: FlowAction): boolean;
};

export type FlowStore = StoreApi<FlowStoreState>;

const flowLog = log.logger('flow');

export function createFlowStore(initial: Flow = INITIAL_FLOW): FlowStore {
  return createStore<FlowStoreState>()((set, get) => ({
    ...initial,
    send: (action) => {
      const current = get();
      const next = transition(current, action);
      if (!next) {
        flowLog.debug(`'${action}' refused in state '${current.state}'`);
        return false;
      }
      flowLog.info(`${current.state} → ${next.state} (${action})`);
      set(next);
      return true;
    },
  }));
}
