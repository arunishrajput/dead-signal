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

export type FlowAction =
  | 'bootComplete'
  | 'openSettings'
  | 'closeSettings'
  | 'startGame'
  | 'loadComplete'
  | 'pause'
  | 'resume'
  | 'die'
  | 'retry'
  | 'quitToTitle'
  | 'reachEnding'
  | 'endingComplete'
  | 'showCredits'
  | 'creditsComplete';

export type Flow = {
  readonly state: FlowState;
  /** Where `closeSettings` returns: settings opens from the title screen or the pause menu. */
  readonly settingsReturn: 'title' | 'paused' | null;
};

export const INITIAL_FLOW: Flow = { state: 'boot', settingsReturn: null };

/** For each action, the states it may fire from and where it leads. Anything else is refused. */
const TRANSITIONS: Readonly<Record<FlowAction, Partial<Record<FlowState, FlowState>>>> = {
  bootComplete: { boot: 'title' },
  openSettings: { title: 'settings', paused: 'settings' },
  closeSettings: {}, // resolved from settingsReturn below
  startGame: { title: 'loading' },
  loadComplete: { loading: 'playing' },
  pause: { playing: 'paused' },
  resume: { paused: 'playing' },
  die: { playing: 'dead' },
  retry: { dead: 'loading' },
  quitToTitle: { paused: 'title', dead: 'title' },
  reachEnding: { playing: 'ending' },
  endingComplete: { ending: 'credits' },
  showCredits: { title: 'credits' },
  creditsComplete: { credits: 'title' },
};

/** The next flow, or null when `action` isn't allowed from the current state (a guard). */
export function transition(flow: Flow, action: FlowAction): Flow | null {
  if (action === 'closeSettings') {
    return flow.state === 'settings' && flow.settingsReturn
      ? { state: flow.settingsReturn, settingsReturn: null }
      : null;
  }
  const next = TRANSITIONS[action][flow.state];
  if (!next) return null;
  if (action === 'openSettings') {
    return { state: next, settingsReturn: flow.state === 'paused' ? 'paused' : 'title' };
  }
  return { state: next, settingsReturn: null };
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
