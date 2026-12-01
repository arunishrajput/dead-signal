import type { FlagValue, RiddleDef } from '@content/schemas/narrative.schema';
import { STORY_TUNING } from '@content/tuning/story';
import type { Point } from './actions';
import { facing, holdToSpeak, silenceOutcome, wordAt } from './riddles';

export type RiddleOutcome = 'right' | 'wrong' | 'meri' | 'uski' | 'third' | 'empty' | 'haan';

/** What a riddle reaches (P15.7). */
export type RiddlePorts = {
  /** A line through the radio, or spoken from a point. */
  playLine(line: string, from?: Point): void;
  setFlag(key: string, value: FlagValue): void;
  /** The player's set: carried, on, the dial. */
  radio(): { readonly carried: boolean; readonly on: boolean; readonly freqKhz: number };
  interactHeld(): boolean;
  tales(): number;
  /** Takes the last collected tale out of the register; its id, or null (none to burn). */
  burnTale(): string | null;
  /** The Director held at Peak (true) or let go (P15.7: a wrong answer's hunt). */
  hunt(on: boolean): void;
  /** A Nishi call in Sharda's voice that doesn't kill (the silence's two). */
  callNishi(): void;
  /** Where the player stands and faces (yaw 0 faces −z, + turns left). */
  view(): { readonly x: number; readonly y: number; readonly z: number; readonly yawRad: number };
  /** The Vetala takes him (silence without the tales): a death, a retry from the last save. */
  die(): void;
  asked(night: number): void;
  answered(night: number, outcome: RiddleOutcome): void;
};

type Phase = 'asking' | 'open' | 'truth' | 'hunt' | 'third' | 'empty' | 'done';

export type RiddleRun = {
  readonly night: number;
  readonly phase: Phase;
  readonly t: number;
  /** The word the dial is on, and how long it's been held. */
  readonly word: string | null;
  readonly heldS: number;
};

export type Riddler = {
  /**
   * Asks night `night`'s riddle (false: none for it, or one is running). `speed` runs its timeline
   * faster (debug and tests: the silence's 45 s); the hold to speak a word is never sped.
   */
  start(night: number, speed?: number): boolean;
  update(dtS: number): void;
  /** A Nishi took the player (`nishi:ended { taken }`): in the last riddle's silence, Haan. */
  nishiTaken(): void;
  /** Stops at once (a skip to another chapter), nothing decided. */
  abort(): void;
  readonly running: RiddleRun | null;
};

/**
 * The Vetala's riddles (P15.7, GDD §4.1, §5): asked through the radio; the words come on the dial
 * (`flag:nN.riddle-open`); a word held `holdS` on its channel is spoken. Right: the truth, then the
 * night's flags (its dawn). Wrong: the price, a tale burned, the Director held at Peak for the
 * hunt, then the flags. Night 5: Meri or Uski decide it; silence (no word spoken for `afterS`
 * while it goads and two spared Nishi calls come in Sharda's voice) brings the Third Call to one
 * who carries every tale (three calls from behind; turned toward, Sharda's "Main hoon"), and
 * emptiness, then death, to one who doesn't; a Nishi answered in the silence is Haan.
 */
export function createRiddler(
  defs: readonly RiddleDef[],
  ports: RiddlePorts,
  t = STORY_TUNING.riddle,
): Riddler {
  const byNight = new Map(defs.map((d) => [d.night, d]));
  let run: {
    def: RiddleDef;
    phase: Phase;
    t: number;
    word: string | null;
    heldS: number;
    next: number;
    callAt: Point | null;
    speed: number;
  } | null = null;

  const openWords = (on: boolean): void => {
    if (run) ports.setFlag(`flag:n${run.def.night}.riddle-open`, on);
  };
  const enter = (phase: Phase): void => {
    if (!run) return;
    run.phase = phase;
    run.t = 0;
    run.next = 0;
  };
  const done = (outcome: RiddleOutcome, finalAnswer?: string): void => {
    if (!run) return;
    const n = run.def.night;
    openWords(false);
    if (finalAnswer) ports.setFlag('flag:n5.final-answer', finalAnswer);
    if (outcome === 'right') ports.setFlag(`flag:n${n}.riddle-right`, true);
    // Emptiness ends in death: its flag stays unset, so a retry asks again.
    if (outcome !== 'empty') ports.setFlag(`flag:n${n}.riddle-done`, true);
    ports.answered(n, outcome);
    run.phase = 'done';
    run = null;
  };
  const speak = (answer: RiddleDef['words'][number]['answer']): void => {
    if (!run) return;
    const def = run.def;
    openWords(false);
    if (answer === 'meri' || answer === 'uski') {
      done(answer, answer);
      return;
    }
    if (answer === 'right') {
      ports.playLine(def.right);
      enter('truth');
      return;
    }
    if (def.wrong) ports.playLine(def.wrong);
    ports.burnTale();
    ports.hunt(true);
    enter('hunt');
  };

  return {
    start(night, speed = 1) {
      const def = byNight.get(night);
      if (!def || run) return false;
      run = { def, phase: 'asking', t: 0, word: null, heldS: 0, next: 0, callAt: null, speed };
      ports.playLine(def.question);
      ports.asked(night);
      return true;
    },
    update(realDtS) {
      if (!run) return;
      const dtS = realDtS * run.speed;
      run.t += dtS;
      const def = run.def;
      switch (run.phase) {
        case 'asking':
          if (run.t >= t.askS) {
            enter('open');
            openWords(true);
          }
          return;
        case 'open': {
          const set = ports.radio();
          const w = set.carried && set.on ? wordAt(def, set.freqKhz, t.toleranceKhz) : null;
          if ((w?.word ?? null) !== run.word) run.heldS = 0;
          run.word = w?.word ?? null;
          const held = holdToSpeak(run.heldS, w !== null && ports.interactHeld(), realDtS, t.holdS);
          run.heldS = held.heldS;
          if (held.spoken && w) {
            speak(w.answer);
            return;
          }
          // The last riddle's silence.
          const s = def.silence;
          if (!s) return;
          for (const g of s.goads) if (run.t - dtS < g.at && run.t >= g.at) ports.playLine(g.line);
          for (const at of s.nishiAt) if (run.t - dtS < at && run.t >= at) ports.callNishi();
          if (run.t >= s.afterS) {
            openWords(false);
            if (silenceOutcome(ports.tales(), s.tales) === 'third') {
              const v = ports.view();
              // Behind him, where he faces away from.
              run.callAt = {
                x: v.x + Math.sin(v.yawRad) * t.thirdBehindM,
                y: v.y + 1.5,
                z: v.z + Math.cos(v.yawRad) * t.thirdBehindM,
              };
              enter('third');
            } else {
              ports.playLine(s.empty);
              enter('empty');
            }
          }
          return;
        }
        case 'truth':
          if (run.t >= t.truthS) done('right');
          return;
        case 'hunt':
          if (run.t >= t.huntS) {
            ports.hunt(false);
            done('wrong');
          }
          return;
        case 'third': {
          const s = def.silence;
          const at = run.callAt;
          if (!s || !at) return;
          while (run.next < s.thirdCall.length && run.t >= run.next * t.thirdGapS) {
            const line = s.thirdCall[run.next];
            run.next += 1;
            if (line) ports.playLine(line, at);
          }
          // Answered: he turns to the third call.
          if (run.next >= s.thirdCall.length && facing(ports.view(), at, t.thirdFaceDeg)) {
            if (s.mainHoon) ports.playLine(s.mainHoon, at);
            done('third', 'silence');
          }
          return;
        }
        case 'empty': {
          const s = def.silence;
          if (s && run.next === 0 && run.t >= t.emptyDieS / 2) {
            run.next = 1;
            ports.playLine(s.hint);
          }
          if (run.t >= t.emptyDieS) {
            done('empty', 'silence');
            ports.die();
          }
          return;
        }
        default:
          return;
      }
    },
    nishiTaken() {
      if (run?.phase === 'open' && run.def.silence) done('haan', 'haan');
    },
    abort() {
      if (!run) return;
      if (run.phase === 'hunt') ports.hunt(false);
      openWords(false);
      run = null;
    },
    get running() {
      return run
        ? { night: run.def.night, phase: run.phase, t: run.t, word: run.word, heldS: run.heldS }
        : null;
    },
  };
}
