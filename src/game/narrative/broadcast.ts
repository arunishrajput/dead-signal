import type { BroadcastDef } from '@content/schemas/narrative.schema';
import { STORY_TUNING } from '@content/tuning/story';

/** What the broadcast reaches (P15.5). */
export type BroadcastPorts = {
  /** A programme line, through every radio (the player's set's chain). */
  playLine(line: string): void;
  /** Are the player's ears covered (hold V)? */
  earsCovered(): boolean;
  /** The Other Kalaghat's target (0 … 1); the screen's tint follows. */
  setOther(target: number): void;
  setListeners(active: boolean): void;
  /** The town's lamps go out (true) or come back. */
  setLamps(lit: boolean): void;
  /** Holds the broadcast's weather (null: back to the schedule). */
  setWeather(state: string | null): void;
  lockDirector(on: boolean): void;
  /** Is it real midnight where the player is (the browser clock; GDD §5)? Marks it if so. */
  realMidnight(): boolean;
  /** The player's set on, tuned to the Signal (when carried and charged). */
  radioToSignal(khz: number): void;
  /** The name was heard: the heart's spike, the flag, the event. */
  nameHeard(night: number): void;
  /** The heard name's price at the end: the screen blacks out and the clock loses minutes. */
  loseTime(minutes: number, blackoutS: number): void;
  started(night: number): void;
  /** Over: the night's flag, `broadcast:ended`. */
  ended(night: number): void;
};

export type BroadcastRun = {
  readonly night: number;
  readonly t: number;
  readonly heard: boolean;
  readonly next: number;
};

export type Broadcaster = {
  /** Starts night `night`'s broadcast (false: none for it, or one is running). */
  start(night: number): boolean;
  update(dtS: number): void;
  /** Runs to its end now (debug), the programme's remaining lines unplayed. */
  finish(): void;
  /** Stops at once without finishing (a skip to another chapter), putting the world back. */
  abort(): void;
  readonly running: BroadcastRun | null;
};

/**
 * The Midnight Broadcast (P15.5, GDD §4): at its start every radio switches on (the player's set
 * to the Signal), the Director steps back, the town's lamps die, the Listeners wake, the weather
 * turns and the town eases into the Other Kalaghat; the programme's lines play on time; the
 * own-name line, heard with ears open at its `nameAtS`, takes courage at once and time at the end
 * (GDD §2.4 rule 1). At `lengthS` it ends: the Listeners still, the lamps back, the weather
 * released, the town eases back, the night's flag set and `broadcast:ended` (the autosave).
 */
export function createBroadcaster(
  defs: readonly BroadcastDef[],
  ports: BroadcastPorts,
  t = STORY_TUNING.broadcast,
): Broadcaster {
  const byNight = new Map(defs.map((d) => [d.night, d]));
  type Line = BroadcastDef['lines'][number];
  let run: {
    def: BroadcastDef;
    lines: readonly Line[];
    /** Its length: the night's, or longer at real midnight (P17.5). */
    lengthS: number;
    t: number;
    next: number;
    heard: boolean;
    checked: boolean;
  } | null = null;

  const restore = (): void => {
    ports.setOther(0);
    ports.setListeners(false);
    ports.setLamps(true);
    ports.setWeather(null);
    ports.lockDirector(false);
  };
  const end = (): void => {
    if (!run) return;
    const { def, heard } = run;
    run = null;
    restore();
    if (heard) ports.loseTime(t.lostMinutes, t.blackoutS);
    ports.ended(def.night);
  };

  return {
    start(night) {
      const def = byNight.get(night);
      if (!def || run) return false;
      // At real midnight the Vetala has a word for the hour where you are (GDD §5).
      const isLate = ports.realMidnight();
      const m = t.realMidnight;
      const late = isLate
        ? [
            { at: m.at, line: m.line, ownName: false },
            // An extended broadcast: tale fragments after its outro (P17.5).
            ...m.extras.map((x) => ({ at: def.lengthS + x.afterS, line: x.line, ownName: false })),
          ]
        : [];
      const lines = [...def.lines, ...late].sort((a, b) => a.at - b.at);
      const lengthS = def.lengthS + (isLate ? m.extendS : 0);
      run = { def, lines, lengthS, t: 0, next: 0, heard: false, checked: false };
      ports.lockDirector(true);
      ports.radioToSignal(t.signalKhz);
      ports.setLamps(false);
      ports.setListeners(true);
      ports.setWeather(def.weather);
      ports.setOther(1);
      ports.started(night);
      this.update(0);
      return true;
    },
    update(dtS) {
      if (!run) return;
      run.t += dtS;
      const { lines } = run;
      while (run.next < lines.length) {
        const line = lines[run.next];
        if (!line || line.at > run.t) break;
        run.next += 1;
        ports.playLine(line.line);
      }
      // The name: ears open when it's said, it's heard.
      const own = lines.find((l) => l.ownName);
      if (own && !run.checked && run.t >= own.at + t.nameAtS) {
        run.checked = true;
        if (!ports.earsCovered()) {
          run.heard = true;
          ports.nameHeard(run.def.night);
        }
      }
      if (run.t >= run.lengthS) end();
    },
    finish: () => end(),
    abort() {
      if (!run) return;
      run = null;
      restore();
    },
    get running() {
      return run ? { night: run.def.night, t: run.t, heard: run.heard, next: run.next } : null;
    },
  };
}
