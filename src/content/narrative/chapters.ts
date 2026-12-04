import type { ChapterDef } from '../schemas/narrative.schema';
import { ChaptersSchema } from '../schemas/narrative.schema';

/**
 * The chapters (P15.4, GDD §4): the Prologue, five nights, the Epilogue. Each night's broadcast
 * is where the night's objective sends him (GDD §4); the Director's profile and creature set
 * follow the threats the GDD gives each night (Night 1: the Chudail only, her introduction;
 * Night 2 brings the Pishach and the Nishi; Night 4 is the pack's). Daytime is skipped: a
 * chapter's dawn jumps the clock to the next one's `start`.
 */
export const CHAPTERS: readonly ChapterDef[] = ChaptersSchema.parse([
  {
    id: 'prologue',
    night: 0,
    start: '18:30',
    broadcast: null,
    director: 'quiet',
    creatures: [],
    closed: ['poi:relay-station', 'poi:haveli', 'poi:kaal-ghat'],
    ends: { flag: 'flag:prologue.done' },
    skips: [
      { flag: 'flag:prologue.arrived' },
      { flag: 'flag:prologue.phone-answered' },
      { flag: 'flag:prologue.radio-given' },
      { flag: 'flag:prologue.done' },
    ],
  },
  {
    id: 'n1',
    night: 1,
    start: '18:30',
    broadcast: { poi: 'poi:bazaar', radiusM: 30 },
    director: 'gentle',
    creatures: ['chudail'],
    closed: ['poi:haveli', 'poi:kaal-ghat'],
    ends: { flag: 'flag:n1.riddle-done' },
    skips: [{ flag: 'flag:n1.broadcast-done' }, { flag: 'flag:n1.riddle-done' }],
  },
  {
    id: 'n2',
    night: 2,
    start: '18:30',
    broadcast: { poi: 'poi:post-exchange', radiusM: 25 },
    director: 'normal',
    creatures: ['chudail', 'pishach', 'nishi'],
    closed: ['poi:haveli'],
    ends: { flag: 'flag:n2.riddle-done' },
    skips: [{ flag: 'flag:n2.broadcast-done' }, { flag: 'flag:n2.riddle-done' }],
  },
  {
    id: 'n3',
    night: 3,
    start: '18:30',
    broadcast: { poi: 'poi:haveli', radiusM: 30 },
    director: 'normal',
    creatures: ['chudail', 'nishi'],
    ends: { flag: 'flag:n3.riddle-done' },
    skips: [{ flag: 'flag:n3.broadcast-done' }, { flag: 'flag:n3.riddle-done' }],
  },
  {
    id: 'n4',
    night: 4,
    start: '18:30',
    broadcast: { poi: 'poi:kaal-ghat', radiusM: 35 },
    director: 'hostile',
    // The Chudail roams the town too (P18.7, the owner); the pack keeps the river.
    creatures: ['chudail', 'pishach', 'nishi'],
    ends: { flag: 'flag:n4.riddle-done' },
    skips: [{ flag: 'flag:n4.broadcast-done' }, { flag: 'flag:n4.riddle-done' }],
  },
  {
    id: 'n5',
    night: 5,
    start: '18:30',
    broadcast: { poi: 'poi:relay-station', radiusM: 40 },
    director: 'finale',
    creatures: ['chudail', 'pishach', 'nishi'],
    ends: { flag: 'flag:ending.reached' },
    skips: [
      { flag: 'flag:n5.broadcast-done' },
      { flag: 'flag:n5.riddle-done' },
      { flag: 'flag:n5.final-answer', value: 'meri' },
      { flag: 'flag:ending.reached', value: 'a' },
    ],
  },
  {
    id: 'epilogue',
    night: 5,
    start: '05:30',
    broadcast: null,
    director: 'quiet',
    creatures: [],
    ends: null,
  },
]);
