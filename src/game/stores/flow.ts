import type { SaveSlotId } from '@content/tuning/save';

/**
 * The game-flow state machine (ARCHITECTURE §11), as a pure transition table:
 * boot → title ⇄ settings → loading → playing ⇄ paused → dead → loading → … → ending → credits → title.
 */

export type FlowState =
  | 'boot'
  | 'title'
  | 'settings'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'dead'
  | 'ending'
  | 'credits';

/** What a game session starts from: a new game, or a save slot. */
export type SessionSource =
  | { readonly kind: 'new' }
  | { readonly kind: 'save'; readonly slot: SaveSlotId };

/**
 * A game session: one mount of the game scene, from loading until the player leaves it. Every new
 * session has a new `id` (the shell keys the game scene by it, so loading a save or retrying after
 * death builds a fresh world from the source).
 */
export type Session = { readonly id: number; readonly source: SessionSource };

export type Flow = {
  readonly state: FlowState;
  /** Where `closeSettings` returns: settings opens from the title screen or the pause menu. */
  readonly settingsReturn: 'title' | 'paused' | null;
  /** The game session in progress (null outside one: boot, the title, credits). */
  readonly session: Session | null;
  /** The last session's id (the next one counts on from it). */
  readonly lastSessionId: number;
  /** The save last written or loaded this session; `retry` reloads it (null: the session's start). */
  readonly lastSave: SaveSlotId | null;
};

/** Actions without a payload. */
export type FlowSignal =
  | 'bootComplete'
  | 'openSettings'
  | 'closeSettings'
  | 'newGame'
  | 'loadComplete'
  /** The session's save couldn't be read: back to the title (the session ends). */
  | 'loadFailed'
  | 'pause'
  | 'resume'
  | 'die'
  | 'retry'
  | 'quitToTitle'
  | 'reachEnding'
  | 'endingComplete'
  | 'showCredits'
  | 'creditsComplete';

export type FlowAction =
  | FlowSignal
  /** Starts a session from a save slot: the title's Continue or Load, the pause or death menu's Load. */
  | { readonly type: 'loadGame'; readonly slot: SaveSlotId }
  /** A save was written to `slot` (a shrine, the autosave): `retry` comes back to it. */
  | { readonly type: 'saved'; readonly slot: SaveSlotId };

export type FlowActionType = FlowSignal | 'loadGame' | 'saved';

export const INITIAL_FLOW: Flow = {
  state: 'boot',
  settingsReturn: null,
  session: null,
  lastSessionId: 0,
  lastSave: null,
};

export function actionType(action: FlowAction): FlowActionType {
  return typeof action === 'string' ? action : action.type;
}

/** For each action, the states it may fire from and where it leads. Anything else is refused. */
const TRANSITIONS: Readonly<Record<FlowActionType, Partial<Record<FlowState, FlowState>>>> = {
  bootComplete: { boot: 'title' },
  openSettings: { title: 'settings', paused: 'settings' },
  closeSettings: {}, // resolved from settingsReturn below
  newGame: { title: 'loading' },
  loadGame: { title: 'loading', paused: 'loading', dead: 'loading' },
  loadComplete: { loading: 'playing' },
  loadFailed: { loading: 'title' },
  pause: { playing: 'paused' },
  resume: { paused: 'playing' },
  die: { playing: 'dead' },
  retry: { dead: 'loading' },
  // Saving happens in play (a shrine, the autosave) or from the pause menu; the state stays.
  saved: { playing: 'playing', paused: 'paused' },
  quitToTitle: { paused: 'title', dead: 'title' },
  reachEnding: { playing: 'ending' },
  endingComplete: { ending: 'credits' },
  showCredits: { title: 'credits' },
  creditsComplete: { credits: 'title' },
};

function startSession(flow: Flow, source: SessionSource): Flow {
  const id = flow.lastSessionId + 1;
  return {
    state: 'loading',
    settingsReturn: null,
    session: { id, source },
    lastSessionId: id,
    lastSave: source.kind === 'save' ? source.slot : null,
  };
}

/** The next flow, or null when `action` isn't allowed from the current state (a guard). */
export function transition(flow: Flow, action: FlowAction): Flow | null {
  const type = actionType(action);
  if (type === 'closeSettings') {
    return flow.state === 'settings' && flow.settingsReturn
      ? { ...flow, state: flow.settingsReturn, settingsReturn: null }
      : null;
  }
  const next = TRANSITIONS[type][flow.state];
  if (!next) return null;
  if (typeof action === 'object') {
    if (action.type === 'loadGame') return startSession(flow, { kind: 'save', slot: action.slot });
    return { ...flow, lastSave: action.slot };
  }
  switch (action) {
    case 'openSettings':
      return { ...flow, state: next, settingsReturn: flow.state === 'paused' ? 'paused' : 'title' };
    case 'newGame':
      return startSession(flow, { kind: 'new' });
    case 'retry':
      // The last save, or (none yet) what this session started from.
      return startSession(
        flow,
        flow.lastSave
          ? { kind: 'save', slot: flow.lastSave }
          : (flow.session?.source ?? { kind: 'new' }),
      );
    default:
      break;
  }
  // Leaving the game for the title or the credits ends the session.
  const leaves = next === 'title' || next === 'credits';
  return {
    ...flow,
    state: next,
    settingsReturn: null,
    ...(leaves ? { session: null, lastSave: null } : {}),
  };
}

/**
 * True while a game session exists (the game scene stays mounted): from loading until the player
 * leaves for the title, including settings opened from the pause menu.
 */
export function isInGame(flow: Flow): boolean {
  switch (flow.state) {
    case 'loading':
    case 'playing':
    case 'paused':
    case 'dead':
    case 'ending':
      return true;
    case 'settings':
      return flow.settingsReturn === 'paused';
    default:
      return false;
  }
}

/** True while the world simulation should run (the Scheduler pauses otherwise). */
export function isSimulating(state: FlowState): boolean {
  return state === 'playing';
}
