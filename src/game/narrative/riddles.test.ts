import { VOICE_LINES } from '@content/audio/voice-lines';
import { RIDDLES } from '@content/narrative/riddles';
import { STORY_TUNING } from '@content/tuning/story';
import { describe, expect, it } from 'vitest';
import type { RiddleOutcome, RiddlePorts } from './riddler';
import { createRiddler } from './riddler';
import { facing, holdToSpeak, silenceOutcome, wordAt } from './riddles';

const T = STORY_TUNING.riddle;
const n1 = RIDDLES[0];
const n5 = RIDDLES[4];

function harness(opts: { tales?: number } = {}) {
  const flags: Record<string, unknown> = {};
  const lines: string[] = [];
  const outcomes: RiddleOutcome[] = [];
  const state = {
    radio: { carried: true, on: true, freqKhz: 531 },
    interact: false,
    tales: opts.tales ?? 0,
    view: { x: 0, y: 0, z: 0, yawRad: 0 },
    hunting: false,
    nishi: 0,
    burned: 0,
    died: false,
  };
  const ports: RiddlePorts = {
    playLine: (l) => lines.push(l),
    setFlag: (k, v) => {
      flags[k] = v;
    },
    radio: () => state.radio,
    interactHeld: () => state.interact,
    tales: () => state.tales,
    burnTale: () => {
      state.burned += 1;
      return 'tale:01';
    },
    hunt: (on) => {
      state.hunting = on;
    },
    callNishi: () => {
      state.nishi += 1;
    },
    view: () => state.view,
    die: () => {
      state.died = true;
    },
    asked: () => {},
    answered: (_n, o) => outcomes.push(o),
  };
  const r = createRiddler(RIDDLES, ports);
  const run = (s: number) => {
    for (let t = 0; t < s - 1e-9; t += 0.1) r.update(0.1);
  };
  /** Asks, then tunes to `khz` and holds for the speaking time. */
  const answer = (night: number, khz: number) => {
    r.start(night);
    run(T.askS + 0.2);
    state.radio = { ...state.radio, freqKhz: khz };
    state.interact = true;
    run(T.holdS + 0.3);
    state.interact = false;
  };
  return { flags, lines, outcomes, state, r, run, answer };
}

describe('the answer logic', () => {
  it('finds the word the dial is on, within the tolerance', () => {
    expect(wordAt(n1!, 612, 4.5)?.word).toBe('naam');
    expect(wordAt(n1!, 615, 4.5)?.word).toBe('naam');
    expect(wordAt(n1!, 620, 4.5)).toBeNull();
    expect(wordAt(n1!, 1352, 4.5)?.word).toBe('raat');
  });

  it('speaks a word held long enough, once; letting go starts over', () => {
    let h = holdToSpeak(0, true, 1, 3);
    h = holdToSpeak(h.heldS, true, 1.5, 3);
    expect(h.spoken).toBe(false);
    h = holdToSpeak(h.heldS, true, 0.6, 3);
    expect(h.spoken).toBe(true);
    expect(holdToSpeak(h.heldS, true, 1, 3).spoken).toBe(false);
    expect(holdToSpeak(2.9, false, 1, 3)).toEqual({ heldS: 0, spoken: false });
  });

  it('the silence answers only for one who carries every tale', () => {
    expect(silenceOutcome(25, 25)).toBe('third');
    expect(silenceOutcome(24, 25)).toBe('empty');
  });

  it('knows when he faces a point', () => {
    expect(facing({ x: 0, z: 0, yawRad: 0 }, { x: 0, z: -5 }, 50)).toBe(true);
    expect(facing({ x: 0, z: 0, yawRad: 0 }, { x: 0, z: 5 }, 50)).toBe(false);
    expect(facing({ x: 0, z: 0, yawRad: Math.PI }, { x: 0, z: 5 }, 50)).toBe(true);
  });

  it('content: GDD §4.1’s answers, distinct channels, every line in the voice lines', () => {
    const right = RIDDLES.slice(0, 4).map((r) => r.words.find((w) => w.answer === 'right')?.word);
    expect(right).toEqual(['naam', 'awaaz', 'saans', 'raaz']);
    expect(n5?.words.map((w) => w.answer)).toEqual(['meri', 'uski']);
    const ids = new Set(VOICE_LINES.map((l) => l.id));
    for (const r of RIDDLES) {
      const all = [
        r.question,
        r.right,
        ...(r.wrong ? [r.wrong] : []),
        ...r.words.map((w) => w.line),
      ];
      if (r.silence) {
        const s = r.silence;
        all.push(s.empty, s.hint, ...s.thirdCall, ...s.goads.map((g) => g.line));
        if (s.mainHoon) all.push(s.mainHoon);
      }
      for (const l of all) expect(ids.has(l), l).toBe(true);
      expect(new Set(r.words.map((w) => w.khz)).size).toBe(r.words.length);
    }
  });
});

describe('the riddles’ outcomes', () => {
  it('right: the words come on, the truth, then the night’s flags', () => {
    const h = harness();
    h.r.start(1);
    expect(h.lines).toEqual(['line:n1-riddle']);
    h.run(T.askS + 0.2);
    expect(h.flags['flag:n1.riddle-open']).toBe(true);
    h.state.radio = { ...h.state.radio, freqKhz: 612 };
    h.state.interact = true;
    h.run(T.holdS + 0.3);
    expect(h.lines).toContain('line:n1-riddle-right');
    expect(h.flags['flag:n1.riddle-open']).toBe(false);
    h.run(T.truthS + 0.2);
    expect(h.outcomes).toEqual(['right']);
    expect(h.flags).toMatchObject({ 'flag:n1.riddle-right': true, 'flag:n1.riddle-done': true });
  });

  it('wrong: the price, a tale burned, the hunt, then dawn', () => {
    const h = harness();
    h.answer(1, 783);
    expect(h.lines).toContain('line:n1-riddle-wrong');
    expect(h.state).toMatchObject({ burned: 1, hunting: true });
    expect(h.flags['flag:n1.riddle-done']).toBeUndefined();
    h.run(T.huntS + 0.2);
    expect(h.state.hunting).toBe(false);
    expect(h.outcomes).toEqual(['wrong']);
    expect(h.flags['flag:n1.riddle-done']).toBe(true);
    expect(h.flags['flag:n1.riddle-right']).toBeUndefined();
  });

  it('a word needs the radio on: off, nothing is spoken', () => {
    const h = harness();
    h.state.radio = { carried: true, on: false, freqKhz: 612 };
    h.r.start(1);
    h.run(T.askS + 0.2);
    h.state.interact = true;
    h.run(T.holdS + 1);
    expect(h.outcomes).toEqual([]);
  });

  it('Night 5: Meri and Uski decide it at once', () => {
    for (const [khz, word] of [
      [666, 'meri'],
      [1224, 'uski'],
    ] as const) {
      const h = harness();
      h.answer(5, khz);
      expect(h.outcomes).toEqual([word]);
      expect(h.flags).toMatchObject({ 'flag:n5.final-answer': word, 'flag:n5.riddle-done': true });
    }
  });

  it('Night 5’s silence with every tale: goads, two spared calls, then the Third Call answered', () => {
    const h = harness({ tales: 25 });
    h.r.start(5);
    h.run(T.askS + 0.2 + (n5?.silence?.afterS ?? 0) + 0.2);
    expect(h.lines).toEqual(expect.arrayContaining(['line:n5-goad-1', 'line:n5-goad-3']));
    expect(h.state.nishi).toBe(2);
    expect(h.r.running?.phase).toBe('third');
    h.run(3 * T.thirdGapS);
    expect(h.lines).toContain('line:third-call-3');
    // Facing away (the call is behind him): nothing; turned round: answered.
    expect(h.outcomes).toEqual([]);
    h.state.view = { ...h.state.view, yawRad: Math.PI };
    h.run(0.2);
    // "Main hoon" is ending C's prelude's now (P17.5), not the riddler's.
    expect(h.lines).not.toContain('line:sharda-main-hoon');
    expect(h.outcomes).toEqual(['third']);
    expect(h.flags['flag:n5.final-answer']).toBe('silence');
  });

  it('Night 5’s silence without the tales: emptiness, the hint, death; the riddle stays open', () => {
    const h = harness({ tales: 24 });
    h.r.start(5);
    h.run(T.askS + 0.2 + (n5?.silence?.afterS ?? 0) + 0.2 + T.emptyDieS);
    expect(h.lines).toEqual(expect.arrayContaining(['line:n5-empty', 'line:n5-silence-hint']));
    expect(h.state.died).toBe(true);
    expect(h.outcomes).toEqual(['empty']);
    expect(h.flags['flag:n5.riddle-done']).toBeUndefined();
  });

  it('a Nishi answered in the silence is Haan', () => {
    const h = harness();
    h.r.start(5);
    h.run(T.askS + 15);
    h.r.nishiTaken();
    expect(h.outcomes).toEqual(['haan']);
    expect(h.flags['flag:n5.final-answer']).toBe('haan');
  });
});
