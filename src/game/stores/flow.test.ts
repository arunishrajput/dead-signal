import { describe, expect, it } from 'vitest';
import type { Flow, FlowAction, FlowActionType, FlowState } from './flow';
import { actionType, INITIAL_FLOW, isInGame, isSimulating, transition } from './flow';
import { createFlowStore } from './flow.store';

function run(...actions: FlowAction[]): Flow {
  let flow = INITIAL_FLOW;
  for (const action of actions) {
    const next = transition(flow, action);
    if (!next) throw new Error(`'${actionType(action)}' refused in '${flow.state}'`);
    flow = next;
  }
  return flow;
}

const STATES: readonly FlowState[] = [
  'boot',
  'title',
  'settings',
  'loading',
  'playing',
  'paused',
  'dead',
  'ending',
  'credits',
];

/** A path from boot to each state (settings: opened from the title). */
const PATHS: Readonly<Record<FlowState, readonly FlowAction[]>> = {
  boot: [],
  title: ['bootComplete'],
  settings: ['bootComplete', 'openSettings'],
  loading: ['bootComplete', 'newGame'],
  playing: ['bootComplete', 'newGame', 'loadComplete'],
  paused: ['bootComplete', 'newGame', 'loadComplete', 'pause'],
  dead: ['bootComplete', 'newGame', 'loadComplete', 'die'],
  ending: ['bootComplete', 'newGame', 'loadComplete', 'reachEnding'],
  credits: ['bootComplete', 'showCredits'],
};

const load = (slot: 'slot-1' | 'slot-2' | 'slot-3' | 'auto'): FlowAction => ({
  type: 'loadGame',
  slot,
});
const saved = (slot: 'slot-1' | 'slot-2' | 'slot-3' | 'auto'): FlowAction => ({
  type: 'saved',
  slot,
});

/**
 * Every action, the states it fires from and where it leads (ARCHITECTURE §11). `closeSettings`
 * from settings depends on where settings opened; it is tested on its own.
 */
const TABLE: readonly [FlowActionType, FlowAction, Partial<Record<FlowState, FlowState>>][] = [
  ['bootComplete', 'bootComplete', { boot: 'title' }],
  ['openSettings', 'openSettings', { title: 'settings', paused: 'settings' }],
  ['closeSettings', 'closeSettings', { settings: 'title' }],
  ['newGame', 'newGame', { title: 'loading' }],
  ['loadGame', load('slot-2'), { title: 'loading', paused: 'loading', dead: 'loading' }],
  ['loadComplete', 'loadComplete', { loading: 'playing' }],
  ['loadFailed', 'loadFailed', { loading: 'title' }],
  ['pause', 'pause', { playing: 'paused' }],
  ['resume', 'resume', { paused: 'playing' }],
  ['die', 'die', { playing: 'dead' }],
  ['retry', 'retry', { dead: 'loading' }],
  ['saved', saved('auto'), { playing: 'playing', paused: 'paused' }],
  ['quitToTitle', 'quitToTitle', { paused: 'title', dead: 'title' }],
  ['reachEnding', 'reachEnding', { playing: 'ending' }],
  ['endingComplete', 'endingComplete', { ending: 'credits' }],
  ['showCredits', 'showCredits', { title: 'credits' }],
  ['creditsComplete', 'creditsComplete', { credits: 'title' }],
];

describe('flow transitions', () => {
  it.each(TABLE)(
    '%s goes where the table says from every state, and nowhere else',
    (_, action, to) => {
      for (const from of STATES) {
        const next = transition(run(...PATHS[from]), action);
        expect(next?.state ?? null, `${actionType(action)} from ${from}`).toBe(to[from] ?? null);
      }
    },
  );

  it('walks the main path from boot to credits and back to the title', () => {
    expect(
      run(
        'bootComplete',
        'newGame',
        'loadComplete',
        'pause',
        'resume',
        'die',
        'retry',
        'loadComplete',
        'reachEnding',
        'endingComplete',
        'creditsComplete',
      ).state,
    ).toBe('title');
  });

  it('returns from settings to wherever it was opened', () => {
    const fromTitle = run('bootComplete', 'openSettings');
    expect(fromTitle.settingsReturn).toBe('title');
    expect(transition(fromTitle, 'closeSettings')).toMatchObject({
      state: 'title',
      settingsReturn: null,
    });

    const fromPause = run('bootComplete', 'newGame', 'loadComplete', 'pause', 'openSettings');
    expect(fromPause.settingsReturn).toBe('paused');
    const back = transition(fromPause, 'closeSettings');
    expect(back?.state).toBe('paused');
    // The session survives the trip.
    expect(back?.session).toEqual(fromPause.session);
  });

  it('quits to the title from the pause menu and from death, ending the session', () => {
    for (const path of [PATHS.paused, PATHS.dead]) {
      const flow = run(...path, 'quitToTitle');
      expect(flow.state).toBe('title');
      expect(flow.session).toBeNull();
      expect(flow.lastSave).toBeNull();
    }
  });

  it('refuses a guarded action without changing anything', () => {
    const dead = run(...PATHS.dead);
    expect(transition(dead, 'pause')).toBeNull();
    expect(transition(run(...PATHS.loading), 'pause')).toBeNull();
    expect(transition(run(...PATHS.paused), 'die')).toBeNull();
    expect(transition(run(...PATHS.playing), saved('slot-1'))?.state).toBe('playing');
    expect(transition(run(...PATHS.title), saved('slot-1'))).toBeNull();
  });
});

describe('flow sessions', () => {
  it('numbers each session and records what it started from', () => {
    const first = run('bootComplete', 'newGame');
    expect(first.session).toEqual({ id: 1, source: { kind: 'new' } });
    const second = run('bootComplete', 'newGame', 'loadComplete', 'pause', load('slot-3'));
    expect(second.state).toBe('loading');
    expect(second.session).toEqual({ id: 2, source: { kind: 'save', slot: 'slot-3' } });
    expect(second.lastSave).toBe('slot-3');
  });

  it('keeps counting across a return to the title', () => {
    const flow = run('bootComplete', 'newGame', 'loadComplete', 'pause', 'quitToTitle', 'newGame');
    expect(flow.session?.id).toBe(2);
  });

  it('retries from the last save made in the session', () => {
    const flow = run(
      'bootComplete',
      'newGame',
      'loadComplete',
      saved('slot-1'),
      saved('auto'),
      'die',
      'retry',
    );
    expect(flow.session).toEqual({ id: 2, source: { kind: 'save', slot: 'auto' } });
  });

  it('retries from the loaded save when nothing was saved since', () => {
    const flow = run('bootComplete', load('slot-2'), 'loadComplete', 'die', 'retry');
    expect(flow.session?.source).toEqual({ kind: 'save', slot: 'slot-2' });
  });

  it('retries a new game when there is no save to go back to', () => {
    const flow = run('bootComplete', 'newGame', 'loadComplete', 'die', 'retry');
    expect(flow.session).toEqual({ id: 2, source: { kind: 'new' } });
    expect(flow.lastSave).toBeNull();
  });

  it('starts a new game without the previous run’s save', () => {
    const flow = run(
      'bootComplete',
      'newGame',
      'loadComplete',
      saved('slot-1'),
      'pause',
      'quitToTitle',
      'newGame',
      'loadComplete',
      'die',
      'retry',
    );
    expect(flow.session?.source).toEqual({ kind: 'new' });
  });

  it('ends the session when its save fails to load', () => {
    const flow = run('bootComplete', load('slot-1'), 'loadFailed');
    expect(flow.state).toBe('title');
    expect(flow.session).toBeNull();
    expect(flow.lastSave).toBeNull();
  });

  it('ends the session at the credits', () => {
    const flow = run('bootComplete', 'newGame', 'loadComplete', 'reachEnding', 'endingComplete');
    expect(flow.state).toBe('credits');
    expect(flow.session).toBeNull();
  });
});

describe('flow predicates', () => {
  it('keeps the game session through pause, death and in-game settings only', () => {
    expect(isInGame(run(...PATHS.title))).toBe(false);
    expect(isInGame(run(...PATHS.settings))).toBe(false);
    expect(isInGame(run(...PATHS.credits))).toBe(false);
    for (const s of ['loading', 'playing', 'paused', 'dead', 'ending'] as const) {
      expect(isInGame(run(...PATHS[s])), s).toBe(true);
    }
    expect(isInGame(run(...PATHS.paused, 'openSettings'))).toBe(true);
  });

  it('simulates only while playing', () => {
    for (const s of STATES) expect(isSimulating(s), s).toBe(s === 'playing');
  });
});

describe('flow store', () => {
  it('applies allowed actions, refuses guarded ones and notifies subscribers once per change', () => {
    const store = createFlowStore();
    const seen: FlowState[] = [];
    store.subscribe((s) => seen.push(s.state));
    expect(store.getState().send('bootComplete')).toBe(true);
    expect(store.getState().send('pause')).toBe(false);
    expect(store.getState().send({ type: 'loadGame', slot: 'auto' })).toBe(true);
    expect(store.getState().state).toBe('loading');
    expect(store.getState().session?.source).toEqual({ kind: 'save', slot: 'auto' });
    expect(seen).toEqual(['title', 'loading']);
  });
});
