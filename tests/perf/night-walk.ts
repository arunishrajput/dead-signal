/**
 * A scripted night walk (P14.9's playtest, GDD §9): `pnpm playtest:night [--minutes 10]
 * [--renderer webgl] [--url http://localhost:5173] [--time 21:00] [--night 1] [--seed 1]`.
 *
 * The night picks the chapter (P15.4): its Director profile and creature set (Night 1 brings only
 * the Chudail; the Nishi and the Pishach come from Night 2, GDD §4).
 *
 * Opens the open world at the dhaba with the Horror Director live, walks the highway toward the
 * bazaar (steering toward waypoints each second, the torch on), keeps walking through Nishi calls
 * (never turning: the rule), and on a death takes Try again and walks on (the mercy counts them).
 * Once a second it logs the pacing, tension, the heart, the creatures and every Director decision;
 * at the end it prints the time in each pacing state, the scares by class, spawns, Nishi calls,
 * peaks, deaths and fear's range, and writes `test-results/playtest-night-walk.json`. Run it with a
 * dev server up (`pnpm dev`) and nothing else drawing.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const { values } = parseArgs({
  options: {
    minutes: { type: 'string', default: '10' },
    renderer: { type: 'string', default: 'webgl' },
    url: { type: 'string', default: 'http://localhost:5173' },
    time: { type: 'string', default: '21:00' },
    night: { type: 'string', default: '1' },
    seed: { type: 'string', default: '1' },
  },
});
const minutes = Number(values.minutes);
/** The highway from the dhaba toward the bazaar (x, z), past the first Deep Sthaan. */
const ROUTE: readonly (readonly [number, number])[] = [
  [-845, -705],
  [-700, -600],
  [-508, -488],
  [-300, -300],
  [-120, -120],
  [0, 0],
];

type Sample = {
  t: number;
  pacing: string;
  tension: number;
  bpm: number;
  panic: boolean;
  creatures: string[];
  nishi: string;
  flow: string;
};

const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors: string[] = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(e.message));

const startGame = async (first: boolean): Promise<void> => {
  if (first) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: /New Game/ }).click();
  }
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: 180_000 });
  await begin.click();
  await page.waitForFunction(() => window.__DS__?.state().flow === 'playing', null, {
    timeout: 60_000,
  });
  await page.evaluate(
    ({ night, time }) => {
      const ds = window.__DS__ as unknown as {
        director: { lock(on: boolean): void };
        input: { press(a: string): void };
        skipTo(id: string): void;
        setTime(hhmm: string): void;
      };
      if (night !== 1) {
        ds.skipTo(`n${night}`);
        ds.setTime(time);
      }
      ds.director.lock(false);
      ds.input.press('flashlight');
    },
    { night: Number(values.night), time: values.time },
  );
};

const samples: Sample[] = [];
const decisions: { t: number; line: string }[] = [];
let deaths = 0;
try {
  await page.goto(
    `${values.url}/?renderer=${values.renderer}&level=world&spawn=dhaba&time=${values.time}&seed=${values.seed}&skipintro`,
  );
  await startGame(true);
  const endAt = Date.now() + minutes * 60_000;
  let next = 0;
  let seen = 0;
  const t0 = Date.now();
  while (Date.now() < endAt) {
    const s = await page.evaluate(
      ({ route, seen }) => {
        type DS = {
          state(): Record<string, unknown>;
          director: { since(n: number): { next: number; lines: string[] } };
          input: { hold(a: string): void; releaseAll(): void };
          teleport(at: number[], view: { yawDeg: number }): void;
        };
        const ds = window.__DS__ as unknown as DS;
        const st = ds.state() as {
          flow: string;
          player?: { feet: number[] };
          director?: { pacing: string; tension: number };
          fear?: { bpm: number; panicS: number };
          nishi?: { phase: string };
        };
        if (st.flow === 'playing' && st.player) {
          const [x = 0, , z = 0] = st.player.feet;
          // The next waypoint not yet reached.
          let goal = route[route.length - 1] as [number, number];
          for (const w of route) {
            if (Math.hypot(w[0] - x, w[1] - z) > 12) {
              goal = w as [number, number];
              break;
            }
          }
          const calling = st.nishi?.phase === 'calling';
          // Steer toward it, except while a Nishi calls (never turn then).
          if (!calling) {
            const yawDeg = (Math.atan2(-(goal[0] - x), -(goal[1] - z)) * 180) / Math.PI;
            ds.teleport(st.player.feet, { yawDeg });
          }
          ds.input.hold('moveForward');
        }
        const creatures = (
          (
            window.__DS__ as unknown as {
              creatures?: { list(): { kind: string; state: string }[] };
            }
          ).creatures?.list() ?? []
        ).map((c) => `${c.kind}:${c.state}`);
        return {
          flow: st.flow,
          pacing: st.director?.pacing ?? '-',
          tension: st.director?.tension ?? 0,
          bpm: st.fear?.bpm ?? 0,
          panic: (st.fear?.panicS ?? 0) > 0,
          creatures,
          nishi: st.nishi?.phase ?? '-',
          decided: ds.director.since(seen),
        };
      },
      { route: ROUTE, seen },
    );
    const t = Math.round((Date.now() - t0) / 100) / 10;
    samples.push({
      t,
      pacing: s.pacing,
      tension: s.tension,
      bpm: s.bpm,
      panic: s.panic,
      creatures: s.creatures,
      nishi: s.nishi,
      flow: s.flow,
    });
    // The Director's decisions since the last read (numbered: none missed, none twice).
    for (const line of s.decided.lines) decisions.push({ t, line });
    seen = s.decided.next;
    if (s.flow === 'dead') {
      deaths++;
      await page.getByRole('button', { name: /Try again/ }).click();
      await startGame(false);
      seen = 0;
    }
    next += 1000;
    const wait = t0 + next - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
  }
} finally {
  await browser.close();
}

// --- the summary ---------------------------------------------------------------------------
const playing = samples.filter((s) => s.flow === 'playing');
const share: Record<string, number> = {};
for (const s of playing) share[s.pacing] = (share[s.pacing] ?? 0) + 1;
const scares = decisions.filter((d) => d.line.includes('scare scare:'));
const byClass: Record<string, number> = {};
for (const d of scares) {
  const id = d.line.match(/scare (scare:[a-z0-9-]+)/)?.[1] ?? '?';
  byClass[id] = (byClass[id] ?? 0) + 1;
}
const summary = {
  minutes,
  renderer: values.renderer,
  samples: samples.length,
  pacingShare: Object.fromEntries(
    Object.entries(share).map(([k, n]) => [
      k,
      Math.round((n / Math.max(1, playing.length)) * 100) / 100,
    ]),
  ),
  peaks: decisions.filter((d) => d.line.includes('→ peak')).length,
  scares: scares.length,
  scaresById: byClass,
  spawns: decisions.filter((d) => d.line.startsWith('spawned')).length,
  nishi: decisions.filter((d) => d.line.startsWith('nishi')).length,
  deaths,
  bpm: {
    min: Math.min(...playing.map((s) => s.bpm)),
    max: Math.max(...playing.map((s) => s.bpm)),
    mean: playing.reduce((a, s) => a + s.bpm, 0) / Math.max(1, playing.length),
  },
  panics: playing.filter((s, i) => s.panic && !playing[i - 1]?.panic).length,
  consoleErrors: errors,
};
mkdirSync('test-results', { recursive: true });
writeFileSync(
  'test-results/playtest-night-walk.json',
  JSON.stringify({ summary, samples, decisions }, null, 2),
);
console.log(JSON.stringify(summary, null, 2));
