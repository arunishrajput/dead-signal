import type { SequenceDef } from '../schemas/narrative.schema';
import { SequencesSchema } from '../schemas/narrative.schema';

/**
 * The story's scripted sequences (P15.3): timelines run by triggers, chapters and the broadcast.
 * The skeleton's sample walks every kind of step but the creatures; P15.5 adds the broadcast's,
 * P16–P17 the nights'.
 */

// The Prologue's places (P16.1): POI-relative on world axes (the dhaba's frame is turned 180°).
const BHOLA_DOOR = { poi: 'poi:dhaba', at: [7.4, 1.5, 26.43] } as const;
const PCO_PHONE = { poi: 'poi:dhaba', at: [13.17, 1.2, 20.58] } as const;
const TRUCK_CAB = { poi: 'poi:dhaba', at: [27.4, 2, 23] } as const;
const JEEP_BONNET = { poi: 'poi:barricade', at: [2.36, 1, 0.98] } as const;
const DHABA_LIGHTS = { poi: 'poi:dhaba', at: [10, 3, 22] } as const;
/** Lines spoken from a place, in turn: `[at, line]`. */
const from = (where: object, lines: readonly (readonly [number, string])[]) =>
  lines.map(([at, line]) => ({ at, do: 'voice', line, radio: false, from: where }));

// Night 1's places (P16.3): POI-relative on world axes.
const FUSE_BOX = { poi: 'poi:bazaar', at: [-3.9, 1.6, -8.6] } as const;
const SHORTCUT = (at: readonly [number, number, number]) => ({ poi: 'poi:shortcut', at });
const PHC = (at: readonly [number, number, number]) => ({ poi: 'poi:phc-hostel', at });
// The exchange (upstairs at 3.4 m): the board's headset, the desk's phone.
const BOARD = { poi: 'poi:post-exchange', at: [-12.3, 4.9, 8.5] } as const;
const EXCHANGE_PHONE = { poi: 'poi:post-exchange', at: [-7.7, 4.3, 5.55] } as const;
// Night 4's places (P17.2–P17.3): briefs P17-T2's and P17-T3's markers, the bazaar's own.
const GHAT = (marker: string, dy = 0) => ({ poi: 'poi:kaal-ghat', marker, at: [0, dy, 0] });
const BAZAAR = (marker: string, dy = 1.3) => ({ poi: 'poi:bazaar', marker, at: [0, dy, 0] });
const STATION = (marker: string, dy = 0) => ({ poi: 'poi:relay-station', marker, at: [0, dy, 0] });
// The mast's south face at height `h` (its foot the relay station's (0, 14), its section tapering
// from 7 m to 1.4 m over 120 m: `content/tuning/mast.ts`), `dx` across it, a little out from it.
const MAST = (h: number, dx: number) => ({
  poi: 'poi:relay-station',
  at: [dx, h, 14 - (7 - (5.6 * h) / 120) / 2 - 0.25],
});
// Ending A's dawn: beside the highway's milestone at the bus stand, facing the road.
const MILESTONE = { poi: 'poi:bus-stand', at: [-6.24, 0, 2.98] };
// Night 3's places (P17.1): brief P17-T1's markers, `dy` above each (a voice at head height).
const HAVELI = (marker: string, dy = 1.4) => ({ poi: 'poi:haveli', marker, at: [0, dy, 0] });
const BAOLI = (marker: string, dy = 0) => ({ poi: 'poi:baoli', marker, at: [0, dy, 0] });
/** Bhola on the CB, through the set: `[at, line]`. */
const cb = (lines: readonly (readonly [number, string])[]) =>
  lines.map(([at, line]) => ({ at, do: 'voice', line, radio: true }));

export const SEQUENCES: readonly SequenceDef[] = SequencesSchema.parse([
  // Night 1 (P16.3, GDD §4 "Shor").
  {
    id: 'sequence:n1.dusk',
    lengthS: 9,
    steps: [...cb([[4, 'line:n1-bhola-cb-1']]), { at: 8, do: 'hint', actions: ['watch', 'map'] }],
  },
  {
    // The gate chained, the lights blinking with no power; Bhola: the bazaar transformer.
    id: 'sequence:n1.gate',
    lengthS: 18.81,
    steps: [
      { at: 0.5, do: 'voice', line: 'line:n1-vikram-lights', radio: false },
      ...cb([
        [4.46, 'line:n1-bhola-cb-2'],
        [11.81, 'line:n1-bhola-cb-3'],
      ]),
    ],
  },
  {
    // The wire in the carrier: a clunk, the transformer hums, the bazaar has power again.
    id: 'sequence:n1.fuse',
    lengthS: 6,
    steps: [
      { at: 0, do: 'sound', sound: 'sfx/latch-metal-01', from: FUSE_BOX, gain: 1 },
      { at: 0.8, do: 'setFlag', flag: 'flag:n1.fuse-fixed' },
      { at: 1.6, do: 'voice', line: 'line:n1-vikram-fuse', radio: false },
      { at: 5, do: 'note', note: 'note:n1.power-back' },
    ],
  },
  {
    // The first Chudail: a baby's cry in the trees, her voice, then her, down the slope behind;
    // Bhola shouts him behind the woodpile. She searches and goes.
    id: 'sequence:n1.chudail',
    lengthS: 54.5,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0.3, do: 'sound', sound: 'sfx/chudail-lure-cry-01', from: SHORTCUT([-14, 1, -6]) },
      {
        at: 3.5,
        do: 'voice',
        line: 'line:n1-kamini-1',
        radio: false,
        from: SHORTCUT([-14, 1.5, -6]),
      },
      { at: 8, do: 'spawn', creature: 'chudail', target: SHORTCUT([0, 0, 22]) },
      ...cb([[8.4, 'line:n1-bhola-cb-hide']]),
      { at: 9, do: 'hint', actions: ['crouch', 'interact'] },
      { at: 16, do: 'voice', line: 'line:n1-kamini-2', radio: false, from: SHORTCUT([0, 1.5, 10]) },
      { at: 44, do: 'despawn', creature: 'chudail' },
      { at: 45, do: 'setFlag', flag: 'flag:n1.chudail-met' },
      { at: 45, do: 'director', lock: false },
      ...cb([[47, 'line:n1-bhola-cb-4']]),
    ],
  },
  {
    // Bisht's shop tape (tale 10): his patter off the cassette, then the Vetala's question.
    id: 'sequence:any.bisht-tape',
    lengthS: 16.5,
    steps: [
      { at: 0, do: 'voice', line: 'line:n1-tale-repairman-1', radio: false },
      { at: 7.96, do: 'voice', line: 'line:n1-tale-repairman-2', radio: true },
      { at: 15.96, do: 'tale', tale: 'tale:10', via: 'tape' },
    ],
  },
  {
    // Night 2 (P16.4): line 1 patched to the dhaba (23): the operator, then 1986 on the line,
    // Sharda calling Bhola about her son, cut off mid-sentence.
    id: 'sequence:n2.call-1986',
    lengthS: 23.5,
    steps: [
      ...[
        [0.4, 'line:n2-operator-2'],
        [6.56, 'line:n2-sharda-call-1'],
        [12.06, 'line:n2-sharda-call-2'],
        [17.41, 'line:n2-sharda-call-3'],
      ].map(([at, line]) => ({ at, do: 'voice', line, radio: true, from: BOARD })),
      { at: 20.91, do: 'sound', sound: 'sfx/click-metal-01', from: BOARD },
      { at: 21.41, do: 'setFlag', flag: 'flag:n2.call-1986' },
      { at: 21.91, do: 'note', note: 'note:n2.switchboard' },
    ],
  },
  {
    // Night 2 (P16.6): Bhola's last call, on the exchange's phone before midnight.
    id: 'sequence:n2.bhola-call',
    lengthS: 25,
    steps: [
      { at: 0, do: 'setFlag', flag: 'flag:n2.bhola-call' },
      ...[
        [0.5, 'line:n2-bhola-1'],
        [6, 'line:n2-bhola-2'],
        [13.26, 'line:n2-bhola-3'],
        [18.76, 'line:n2-bhola-4'],
      ].map(([at, line]) => ({ at, do: 'voice', line, radio: true, from: EXCHANGE_PHONE })),
    ],
  },
  {
    // The broadcast's outro reads his name: Bhola on the line, his chair, the dial tone. Gone.
    id: 'sequence:n2.bhola-gone',
    lengthS: 11,
    steps: [
      { at: 1, do: 'voice', line: 'line:n2-bhola-5', radio: true, from: EXCHANGE_PHONE },
      { at: 5.5, do: 'sound', sound: 'sfx/creak-wood-02', from: EXCHANGE_PHONE, gain: 0.7 },
      { at: 7.5, do: 'voice', line: 'line:n2-vikram-kaka', radio: false },
      { at: 9.5, do: 'setFlag', flag: 'flag:n2.bhola-gone' },
      { at: 10, do: 'note', note: 'note:n2.bhola-gone' },
    ],
  },
  {
    // Night 2 (P16.6): the bus stand's phone: Jaiswal, at an impossible hour, "just turn around";
    // then the Nishi from behind in his voice (not spared: turning is the death).
    id: 'sequence:n2.jaiswal-nishi',
    lengthS: 8,
    // Spared (P18.7, the owner): the fright, not the punishment. The phone rings once a game.
    steps: [{ at: 5, do: 'nishi', voice: 'jaiswal', spare: true }],
  },
  {
    // Night 2 (P16.5): the morgue. A snarl behind its back wall, then three of them round it;
    // the focus beam holds them, salt keeps them off; they go when the night's done with him.
    id: 'sequence:n2.morgue',
    lengthS: 42,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0.5, do: 'sound', sound: 'sfx/pishach-snarl-01', from: PHC([-18, 1, 34.5]) },
      { at: 2.5, do: 'spawn', creature: 'pishach', target: PHC([-20.5, 0, 32.5]) },
      { at: 3, do: 'spawn', creature: 'pishach', target: PHC([-18, 0, 34.5]) },
      { at: 3.5, do: 'spawn', creature: 'pishach', target: PHC([-15.5, 0, 32.5]) },
      { at: 4.5, do: 'hint', actions: ['flashlight', 'focusBeam'] },
      { at: 40, do: 'despawn', creature: 'pishach' },
      { at: 40.5, do: 'setFlag', flag: 'flag:n2.morgue-done' },
      { at: 40.5, do: 'director', lock: false },
    ],
  },
  {
    // His name was read: Bhola, before the Vetala's riddle (`STORY_TUNING.riddle.startAfterS`).
    id: 'sequence:n1.bhola-name',
    lengthS: 14,
    steps: cb([
      [2, 'line:n1-bhola-name-1'],
      [7, 'line:n1-bhola-name-2'],
    ]),
  },

  // The Prologue (P16.1, GDD §4 "Sanket"). Line spacing follows the placeholders' lengths
  // (`AUDIO_TUNING.voice.placeholder`); retime to the recordings (M15.1).
  {
    // The drive ends: the engine stumbles and dies at the barricade; the dhaba's lights behind.
    id: 'sequence:prologue.breakdown',
    lengthS: 8,
    steps: [
      { at: 0, do: 'slow', scale: 0.5 },
      { at: 0.3, do: 'sound', sound: 'synth:engine-stall', from: JEEP_BONNET, gain: 0.9 },
      { at: 3.2, do: 'voice', line: 'line:prologue-vikram-jeep', radio: false },
      // Softened (P18.7, the P16.8 list's (3)): it turned the view ~150° hard.
      { at: 5, do: 'look', target: DHABA_LIGHTS, s: 2.5, strength: 0.35 },
      { at: 7, do: 'slow', scale: 1 },
      { at: 7.2, do: 'hint', actions: ['moveForward', 'sprint'] },
    ],
  },
  {
    // Gurnam's cassette (tale 1): his voice off the tape, then the Vetala's question.
    id: 'sequence:prologue.gurnam-tape',
    lengthS: 17.5,
    steps: [
      ...from(TRUCK_CAB, [[0, 'line:prologue-tale-gurnam-1']]),
      { at: 6.5, do: 'voice', line: 'line:prologue-tale-gurnam-2', radio: true },
      { at: 17, do: 'tale', tale: 'tale:01', via: 'tape' },
    ],
  },
  {
    // Jaiswal on the trunk line from Dehradun.
    id: 'sequence:prologue.jaiswal',
    lengthS: 26.5,
    steps: [
      { at: 0, do: 'slow', scale: 0.4 },
      ...[
        [0.4, 'line:prologue-jaiswal-1'],
        [4.76, 'line:prologue-jaiswal-2'],
        [10.36, 'line:prologue-jaiswal-3'],
        [15.44, 'line:prologue-jaiswal-4'],
        [20.54, 'line:prologue-jaiswal-5'],
      ].map(([at, line]) => ({ at, do: 'voice', line, radio: true, from: PCO_PHONE })),
      { at: 25.24, do: 'slow', scale: 1 },
      { at: 25.74, do: 'setFlag', flag: 'flag:prologue.call-done' },
    ],
  },
  {
    // Bhola wakes behind his back room's door: who's there, the Shravan curse, the radio.
    id: 'sequence:prologue.bhola',
    lengthS: 61.5,
    steps: [
      ...from(BHOLA_DOOR, [
        [1, 'line:prologue-bhola-who'],
        [5.86, 'line:prologue-bhola-recognise'],
        [10.21, 'line:prologue-bhola-door'],
        [16.17, 'line:prologue-bhola-tea'],
        [23.33, 'line:prologue-bhola-curse-1'],
        [29.69, 'line:prologue-bhola-curse-2'],
        [37.44, 'line:prologue-bhola-curse-3'],
        [45.1, 'line:prologue-bhola-curse-4'],
        [52.86, 'line:prologue-bhola-radio'],
      ]),
      { at: 59.36, do: 'setFlag', flag: 'flag:prologue.bhola-talked' },
    ],
  },
  {
    // The radio in hand: tune to 1008, cover your ears, never turn; then the shrine.
    id: 'sequence:prologue.rules',
    lengthS: 23.5,
    steps: [
      ...from(BHOLA_DOOR, [
        [0.5, 'line:prologue-bhola-tune'],
        [5.5, 'line:prologue-bhola-ears'],
        [10.56, 'line:prologue-bhola-twice'],
        [16.11, 'line:prologue-bhola-shrine'],
      ]),
      { at: 1, do: 'hint', actions: ['radio', 'tuneUp'] },
      { at: 6, do: 'hint', actions: ['coverEars'] },
      { at: 22.11, do: 'setFlag', flag: 'flag:prologue.radio-done' },
    ],
  },
  {
    // 1008 found: he knows the station.
    id: 'sequence:prologue.signal',
    lengthS: 12,
    steps: [
      { at: 9, do: 'voice', line: 'line:prologue-vikram-signal', radio: false },
      { at: 11.5, do: 'setFlag', flag: 'flag:prologue.tuned' },
    ],
  },
  {
    // The first Nishi: his mother's voice from behind, twice; Bhola shouting through the door.
    // Spared (a story call: turning ends it without a death).
    id: 'sequence:prologue.nishi',
    lengthS: 36,
    steps: [
      { at: 0.5, do: 'nishi', voice: 'sharda', spare: true },
      ...from(BHOLA_DOOR, [
        [2.2, 'line:prologue-bhola-dont-turn'],
        [7, 'line:prologue-bhola-keep-walking'],
        [18, 'line:prologue-bhola-gone'],
        [23, 'line:prologue-bhola-lullaby'],
        [29, 'line:prologue-bhola-sleep'],
      ]),
      { at: 7.5, do: 'hint', actions: ['coverEars'] },
      { at: 35, do: 'setFlag', flag: 'flag:prologue.nishi-survived' },
    ],
  },

  // Night 3 (P17.1, GDD §4 "Kothi"): the haveli and the baoli, by brief P17-T1's markers.
  {
    // Into the haveli: a voice upstairs, behind a closed door.
    id: 'sequence:n3.arrive',
    lengthS: 8,
    steps: [
      {
        at: 2,
        do: 'voice',
        line: 'line:n3-dinesh-wall-1',
        radio: false,
        from: HAVELI('dinesh-voice-1'),
      },
      { at: 6.5, do: 'note', note: 'note:n3.dinesh' },
    ],
  },
  {
    // The old Thakur's reels, on the prayer room's reel-to-reel: the pact, its arithmetic, and the
    // rule he passed on to his heir (GDD §2.4 rule 3, from the pact's side).
    id: 'sequence:n3.reels',
    lengthS: 20,
    steps: [
      { at: 0, do: 'sound', sound: 'sfx/click-metal-01', from: HAVELI('prayer-room'), gain: 0.6 },
      { at: 0.8, do: 'voice', line: 'line:n3-bhairav-1', radio: false },
      { at: 6.5, do: 'voice', line: 'line:n3-bhairav-2', radio: false },
      { at: 12.5, do: 'voice', line: 'line:n3-bhairav-3', radio: false },
      { at: 19, do: 'setFlag', flag: 'flag:n3.reels-heard' },
      { at: 19.5, do: 'note', note: 'note:n3.reels' },
    ],
  },
  {
    // The cook's kitchen tape (tale 11): her gossip off the cassette, then the Vetala's question.
    id: 'sequence:any.cook-tape',
    lengthS: 15,
    steps: [
      { at: 0, do: 'voice', line: 'line:n3-tale-cook-1', radio: false },
      { at: 7, do: 'voice', line: 'line:n3-tale-cook-2', radio: true },
      { at: 14.5, do: 'tale', tale: 'tale:11', via: 'tape' },
    ],
  },
  {
    // Dinesh's office tape of 26 August 1986, left outside his door.
    id: 'sequence:n3.dinesh-tape',
    lengthS: 25,
    steps: [
      { at: 0.5, do: 'voice', line: 'line:n3-dinesh-tape-1', radio: false },
      { at: 6.5, do: 'voice', line: 'line:n3-dinesh-tape-2', radio: false },
      { at: 12, do: 'voice', line: 'line:n3-dinesh-tape-3', radio: false },
      { at: 18, do: 'voice', line: 'line:n3-dinesh-tape-4', radio: false },
      { at: 24.5, do: 'setFlag', flag: 'flag:n3.dinesh-tape' },
    ],
  },
  // The baoli's sluice valves: the iron wheel squeals round, the water goes out a landing at a time
  // (`content/world/pools.ts`); turning them is loud, and this is her lair.
  ...([1, 2, 3] as const).map((n) => ({
    id: `sequence:n3.valve-${n}`,
    lengthS: 4,
    steps: [
      { at: 0, do: 'sound', sound: 'sfx/latch-metal-01', from: BAOLI(`landing-${n}`), gain: 1 },
      { at: 0.4, do: 'sound', sound: 'sfx/creak-wood-03', from: BAOLI(`landing-${n}`), gain: 1.2 },
      { at: 1.6, do: 'setFlag', flag: `flag:n3.valve-${n}` },
      { at: 2.2, do: 'sound', sound: 'sfx/creak-wood-01', from: BAOLI('bottom'), gain: 0.8 },
    ],
  })),
  {
    // The floor drained (the water takes ~19 s to go): her lullaby from the far corner, her
    // questions, then her, out of the silt: Night 3's peak (GDD §4: "Chudail (lair, peak
    // hostility)"). Hide, or run for the steps.
    id: 'sequence:n3.kamini-rise',
    lengthS: 32,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 18, do: 'voice', line: 'line:n3-kamini-3', radio: false, from: BAOLI('kamini', 1.2) },
      { at: 22, do: 'voice', line: 'line:n3-kamini-1', radio: false, from: BAOLI('kamini', 1.5) },
      { at: 26, do: 'spawn', creature: 'chudail', target: BAOLI('kamini') },
      { at: 26.5, do: 'setFlag', flag: 'flag:n3.kamini-rose' },
      { at: 27, do: 'hint', actions: ['crouch', 'interact'] },
      { at: 31, do: 'director', lock: false },
    ],
  },
  {
    // At the floor, on 1170: Sharda's lullaby, its rule; he knows the words.
    id: 'sequence:n3.third-call',
    lengthS: 6,
    steps: [
      { at: 1, do: 'voice', line: 'line:n3-vikram-third', radio: false },
      { at: 5, do: 'note', note: 'note:n3.third-call' },
    ],
  },
  {
    // The payal and a lit diya left on her steps: her daughter's anklet back. She grieves, she
    // sings, she goes; from now on her catch only frightens (GDD §8.1).
    id: 'sequence:n3.pacify',
    lengthS: 20,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0, do: 'setFlag', flag: 'flag:n3.kamini-pacified' },
      { at: 0.1, do: 'take', item: 'item:payal' },
      { at: 0.1, do: 'take', item: 'item:diya-filled' },
      { at: 0.4, do: 'sound', sound: 'sfx/cloth-02', from: BAOLI('steps'), gain: 0.6 },
      { at: 3, do: 'voice', line: 'line:n3-kamini-2', radio: false, from: BAOLI('kamini', 1.5) },
      { at: 9, do: 'voice', line: 'line:n3-kamini-3', radio: false, from: BAOLI('steps', 1) },
      { at: 15, do: 'despawn', creature: 'chudail' },
      { at: 16, do: 'note', note: 'note:n3.pacified' },
      { at: 19, do: 'director', lock: false },
    ],
  },
  {
    // The broadcast reads Dinesh last (32 s in): his scream somewhere upstairs, then nothing.
    id: 'sequence:n3.dinesh-taken',
    lengthS: 40,
    steps: [
      {
        at: 33,
        do: 'voice',
        line: 'line:n3-dinesh-scream',
        radio: false,
        from: HAVELI('dinesh-voice-2'),
      },
      { at: 36, do: 'setFlag', flag: 'flag:n3.dinesh-gone' },
      { at: 39, do: 'note', note: 'note:n3.dinesh-gone' },
    ],
  },

  // Night 4 (P17.2–P17.3, GDD §4 "Kaal Ghat"), by brief P17-T2's and P17-T3's markers.
  {
    // On the ghat after dark: the pack comes from the trees on three sides (GDD §4: peak Pishach).
    id: 'sequence:n4.pack',
    lengthS: 8,
    steps: [
      { at: 0, do: 'sound', sound: 'sfx/pishach-screech-01', from: GHAT('pack-1', 1), gain: 1 },
      // One pack (a lone spawn joins a pack within 20 m: brief P17-T2's note), out of the north
      // treeline at pack-1; it fans round him by itself.
      ...(
        [
          [1.5, 0, 0],
          [2, -3, 1],
          [2.5, 3, 1],
          [3, 0, 3],
        ] as const
      ).map(([at, dx, dz]) => ({
        at,
        do: 'spawn',
        creature: 'pishach',
        target: { poi: 'poi:kaal-ghat', marker: 'pack-1', at: [dx, 0, dz] },
      })),
      { at: 3.5, do: 'hint', actions: ['flashlight', 'focusBeam'] },
      { at: 4, do: 'setFlag', flag: 'flag:n4.pack-met' },
      { at: 6, do: 'note', note: 'note:n4.pack' },
    ],
  },
  {
    // Under the bargad: it hangs in the roots, bat-still, and speaks in her voice; it cannot lie.
    // The pack withdraws for it. "Go. See. See that night": the memory follows (queued).
    id: 'sequence:n4.reveal',
    lengthS: 44,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0, do: 'despawn', creature: 'pishach' },
      { at: 0, do: 'slow', scale: 0.5 },
      // The pose faces its marker's yaw + 180° (brief P17-T2: 110 + 180), the ghat unturned.
      {
        at: 0.2,
        do: 'figure',
        figure: 'vetala-hang',
        show: true,
        target: GHAT('vetala-hang', 0),
        yawDeg: 290,
      },
      { at: 0.5, do: 'look', target: GHAT('vetala-hang', -1.4), s: 2.5, strength: 0.7 },
      ...(
        [
          [3, 'line:n4-vetala-1'],
          [9, 'line:n4-vetala-2'],
          [14, 'line:n4-vetala-3'],
          [20.5, 'line:n4-vetala-4'],
          [27, 'line:n4-vetala-5'],
          [35, 'line:n4-vetala-6'],
        ] as const
      ).map(([at, line]) => ({
        at,
        do: 'voice',
        line,
        radio: false,
        from: GHAT('vetala-hang', -1.6),
      })),
      { at: 12, do: 'setFlag', flag: 'flag:n4.vetala-seen' },
      { at: 12.5, do: 'note', note: 'note:n4.vetala' },
      { at: 40, do: 'sequence', sequence: 'sequence:n4.memory' },
    ],
  },
  {
    // The memory (P17.3): Shravan Amavasya 1986, the boy at nine with the fever, the bazaar's street
    // alive at its radios and Sharda reading the register on every set; people fade as their names
    // are read. Then the fever's dark, and the studio's glass: she sees him, a finger to her lips.
    // Back under the bargad in 1997, an hour on.
    id: 'sequence:n4.memory',
    lengthS: 81.76,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0, do: 'fade', to: 1, s: 1.5 },
      { at: 1.6, do: 'figure', figure: 'vetala-hang', show: false },
      { at: 1.6, do: 'memory', on: true, fadeS: 58 },
      { at: 1.6, do: 'child', on: true },
      { at: 1.6, do: 'time', hhmm: '23:40' },
      { at: 1.6, do: 'weather', state: 'drizzle', blendS: 0 },
      {
        at: 1.7,
        do: 'teleport',
        target: { poi: 'poi:bazaar', marker: 'chowk', at: [0, 0, 0] },
        yawDeg: 180,
      },
      { at: 2.5, do: 'fade', to: 0, s: 2 },
      { at: 3.5, do: 'voice', line: 'line:n4-child-throat', radio: false },
      { at: 7.76, do: 'voice', line: 'line:n4-sharda-1986-1', radio: true },
      {
        at: 13.76,
        do: 'voice',
        line: 'line:n4-ghost-turn-up',
        radio: false,
        from: BAZAAR('tea-stall'),
      },
      { at: 17.76, do: 'voice', line: 'line:n4-sharda-1986-2', radio: true },
      { at: 23.76, do: 'voice', line: 'line:n4-child-radios', radio: false },
      {
        at: 28.76,
        do: 'voice',
        line: 'line:n4-ghost-my-name',
        radio: false,
        from: BAZAAR('street'),
      },
      { at: 34.76, do: 'voice', line: 'line:n4-sharda-1986-3', radio: true },
      { at: 41.76, do: 'voice', line: 'line:n4-child-auntie', radio: false },
      { at: 48.76, do: 'voice', line: 'line:n4-sharda-1986-4', radio: true },
      { at: 56.76, do: 'fade', to: 1, s: 3 },
      {
        at: 60.26,
        do: 'teleport',
        target: { poi: 'poi:relay-station', marker: 'glass', at: [0, 0, 0] },
        // Facing the studio through the glass (brief P17-T3's `glass` marker, toward her chair).
        yawDeg: 76,
      },
      {
        at: 60.26,
        do: 'figure',
        figure: 'sharda-mic',
        show: true,
        target: STATION('sharda'),
        yawDeg: 90,
      },
      { at: 61.26, do: 'fade', to: 0, s: 1.5 },
      { at: 65.26, do: 'figure', figure: 'sharda-mic', show: false },
      {
        at: 65.26,
        do: 'figure',
        figure: 'sharda-hush',
        show: true,
        target: STATION('sharda'),
        yawDeg: 90,
      },
      { at: 65.76, do: 'voice', line: 'line:n4-child-ma', radio: false },
      { at: 69.76, do: 'fade', to: 1, s: 2.5 },
      { at: 72.76, do: 'figure', figure: 'sharda-hush', show: false },
      { at: 72.76, do: 'memory', on: false },
      { at: 72.76, do: 'child', on: false },
      { at: 72.76, do: 'time', hhmm: '23:20' },
      { at: 72.76, do: 'weather', state: 'release', blendS: 0 },
      {
        at: 72.86,
        do: 'teleport',
        target: { poi: 'poi:kaal-ghat', marker: 'bargad', at: [0, 0, 0] },
        yawDeg: 0,
      },
      { at: 73.76, do: 'fade', to: 0, s: 2.5 },
      { at: 76.76, do: 'voice', line: 'line:n4-vikram-left-out', radio: false },
      { at: 79.76, do: 'setFlag', flag: 'flag:n4.memory-done' },
      { at: 80.26, do: 'note', note: 'note:n4.memory' },
      { at: 80.76, do: 'director', lock: false },
    ],
  },
  {
    // After the memory, on the register loop: Neelam Negi… Vimla Pant. Between them, him.
    id: 'sequence:n4.gap',
    lengthS: 6,
    steps: [
      { at: 1.5, do: 'voice', line: 'line:n4-vikram-gap', radio: false },
      { at: 5, do: 'setFlag', flag: 'flag:n4.gap-heard' },
      { at: 5.5, do: 'note', note: 'note:n4.gap' },
    ],
  },

  {
    // The bride's wedding songs at the half-decorated mandap (tale 15): her voice, then the question.
    id: 'sequence:any.bride-tape',
    lengthS: 17,
    steps: [
      { at: 0, do: 'voice', line: 'line:n3-tale-bride-1', radio: false },
      { at: 7, do: 'voice', line: 'line:n3-tale-bride-2', radio: true },
      { at: 16.5, do: 'tale', tale: 'tale:15', via: 'tape' },
    ],
  },
  {
    // The Talkies' projector (P16.8 polish 7): it clatters a moment; the projectionist, defiant.
    id: 'sequence:any.projector',
    lengthS: 8,
    steps: [
      { at: 0, do: 'sound', sound: 'sfx/latch-metal-01', gain: 0.8 },
      { at: 0.3, do: 'sound', sound: 'synth:engine-idle', gain: 0.5 },
      { at: 1.5, do: 'voice', line: 'line:n1-tale-projectionist-1', radio: false },
    ],
  },
  // Night 5 (P17.4, GDD §4 "Aadhi Raat"), by brief P17-T3's markers.
  {
    id: 'sequence:n5.home',
    lengthS: 6,
    steps: [
      { at: 0.8, do: 'voice', line: 'line:n5-vikram-home', radio: false },
      { at: 4, do: 'setFlag', flag: 'flag:n5.home' },
      { at: 4.5, do: 'note', note: 'note:n5.home' },
    ],
  },
  {
    // The doorframe: he counts the marks, then reads what's pencilled beside them (tale 24).
    id: 'sequence:n5.marks',
    lengthS: 5,
    steps: [
      { at: 0.3, do: 'voice', line: 'line:n5-vikram-marks', radio: false },
      { at: 4.5, do: 'read', document: 'doc:height-marks' },
    ],
  },
  {
    // Her birthday tape for him, 1985: laughing, a kettle somewhere, utterly alive.
    id: 'sequence:n5.birthday-tape',
    lengthS: 19,
    steps: [
      { at: 0.5, do: 'voice', line: 'line:n5-sharda-tape-1', radio: false },
      { at: 6.5, do: 'voice', line: 'line:n5-sharda-tape-2', radio: false },
      { at: 12, do: 'voice', line: 'line:n5-sharda-tape-3', radio: false },
      { at: 18.5, do: 'setFlag', flag: 'flag:n5.birthday-tape' },
    ],
  },
  {
    // The night engineer's logging cassette (tale 21).
    id: 'sequence:any.engineer-tape',
    lengthS: 19,
    steps: [
      { at: 0, do: 'voice', line: 'line:n5-tale-engineer-1', radio: false },
      { at: 6.5, do: 'voice', line: 'line:n5-tale-engineer-2', radio: true },
      { at: 18.5, do: 'tale', tale: 'tale:21', via: 'tape' },
    ],
  },
  {
    id: 'sequence:n5.fuel',
    lengthS: 3,
    steps: [
      { at: 0, do: 'take', item: 'item:diesel' },
      { at: 0.2, do: 'sound', sound: 'sfx/cloth-03', from: STATION('fuel-tank', 1.2), gain: 0.8 },
      { at: 2.5, do: 'setFlag', flag: 'flag:n5.fuel' },
    ],
  },
  {
    // It caught: his line over the engine; the station's lamps come up (`content/narrative/lamps.ts`).
    id: 'sequence:n5.generator',
    lengthS: 6,
    steps: [
      { at: 0.4, do: 'voice', line: 'line:n5-vikram-generator', radio: false },
      { at: 5, do: 'note', note: 'note:n5.power' },
    ],
  },
  {
    // The climb in the storm: it is on the lattice too, above him, below him, beside him, seen only
    // when the lightning flashes (GDD §8.5: "it crawls the lattice above and below you").
    id: 'sequence:n5.climb',
    lengthS: 36,
    steps: [
      { at: 0, do: 'weather', state: 'storm', blendS: 3 },
      ...(
        [
          [3, 14, 1.4],
          [12, 4, -1.2],
          [22, 25, -1.6],
          [31, 29.2, 0.7],
        ] as const
      ).flatMap(([at, h, dx]) => [
        { at, do: 'scare', scare: 'scare:lightning-near' },
        {
          at: at + 0.1,
          do: 'figure',
          figure: 'vetala-cling',
          show: true,
          target: MAST(h, dx),
          yawDeg: 180,
        },
        { at: at + 0.8, do: 'figure', figure: 'vetala-cling', show: false },
      ]),
      { at: 5, do: 'voice', line: 'line:n5-vetala-mast-1', radio: false, from: MAST(14, 1.4) },
      { at: 14, do: 'voice', line: 'line:n5-vetala-mast-2', radio: false, from: MAST(5, -1) },
      { at: 25, do: 'voice', line: 'line:n5-vetala-mast-3', radio: false, from: MAST(25, -1.2) },
    ],
  },
  {
    // The top: the feeder's box, its cable cut through in 1986: the tower speaks with no power.
    // Its appointment kept, it sends him down to the studio.
    id: 'sequence:n5.mast-top',
    lengthS: 12,
    steps: [
      { at: 0, do: 'setFlag', flag: 'flag:n5.climbed' },
      { at: 0.5, do: 'note', note: 'note:n5.feeder' },
      { at: 1.5, do: 'voice', line: 'line:n5-vetala-mast-4', radio: false, from: MAST(31, 0) },
      { at: 6.5, do: 'fade', to: 1, s: 2 },
      { at: 8.6, do: 'teleport', target: STATION('studio'), yawDeg: 0 },
      { at: 8.7, do: 'setFlag', flag: 'flag:n5.studio' },
      { at: 9, do: 'fade', to: 0, s: 2 },
      { at: 11, do: 'note', note: 'note:n5.studio' },
    ],
  },

  // The endings (P15.9 skeletons; P17.5 in full, GDD §5). Each has a prelude after the final
  // answer (`content/narrative/endings.ts`) and, but the secret, an Epilogue at the night's dawn.
  // A, "Bujh Gaya": "Meri". The tower reads his name on and on until he pulls the transmitter's
  // switch; its throat breaks and everyone it held goes to ash. At dawn he sits at the highway's
  // milestone, the radio in his lap, and the lender calls the loan home.
  {
    id: 'sequence:ending.a-prelude',
    lengthS: 64,
    steps: [
      ...[1, 13, 25, 37, 49, 61].map((at) => ({
        at,
        do: 'voice',
        line: 'line:broadcast-name-vikram',
        radio: true,
      })),
      { at: 4, do: 'hint', actions: ['interact'] },
    ],
  },
  {
    id: 'sequence:ending.a-throat',
    lengthS: 16,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0, do: 'sound', sound: 'synth:engine-stall', gain: 1 },
      { at: 0.6, do: 'voice', line: 'line:ending-a-1', radio: true },
      // Everyone it held, freed: the shades crumble.
      { at: 2, do: 'memory', on: true, living: false, lamps: false, fadeS: 9 },
      { at: 7.5, do: 'voice', line: 'line:ending-a-2', radio: true },
      { at: 14, do: 'setFlag', flag: 'flag:ending.a-sabotaged' },
    ],
  },
  {
    id: 'sequence:ending.a',
    lengthS: 24,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0, do: 'fade', to: 1, s: 0 },
      { at: 0.1, do: 'memory', on: false },
      { at: 0.1, do: 'weather', state: 'clear', blendS: 0 },
      { at: 0.1, do: 'time', hhmm: '05:40' },
      { at: 0.2, do: 'teleport', target: MILESTONE, yawDeg: -53.13 },
      // Sitting down by it (a child's height), not getting up.
      { at: 0.2, do: 'child', on: true },
      { at: 0.3, do: 'slow', scale: 0.2 },
      { at: 1, do: 'fade', to: 0, s: 4 },
      { at: 7, do: 'voice', line: 'line:ending-a-3', radio: true },
      { at: 16, do: 'fade', to: 1, s: 7 },
    ],
  },
  // B, "Nayi Awaaz": "Uski". It offers him her microphone; he reads new names into it (Jaiswal-ji
  // first). Epilogue: a night shift at a small relay somewhere else, his voice warm and wry as hers.
  {
    id: 'sequence:ending.b-prelude',
    lengthS: 9,
    steps: [
      { at: 0.5, do: 'voice', line: 'line:ending-b-1', radio: true },
      { at: 6, do: 'hint', actions: ['interact'] },
    ],
  },
  {
    id: 'sequence:ending.b-read',
    lengthS: 9,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0.3, do: 'voice', line: 'line:ending-b-2', radio: true },
      { at: 8, do: 'setFlag', flag: 'flag:ending.b-read' },
    ],
  },
  {
    id: 'sequence:ending.b',
    lengthS: 22,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0, do: 'fade', to: 1, s: 0 },
      { at: 0.1, do: 'time', hhmm: '23:59' },
      { at: 0.1, do: 'weather', state: 'drizzle', blendS: 0 },
      { at: 0.2, do: 'teleport', target: STATION('mic'), yawDeg: 0 },
      { at: 0.3, do: 'slow', scale: 0.3 },
      { at: 1, do: 'fade', to: 0, s: 3 },
      { at: 5, do: 'voice', line: 'line:ending-b-3', radio: true },
      { at: 14, do: 'fade', to: 1, s: 6 },
    ],
  },
  // C, "Teesri Pukaar": silence with all 25 tales; the third call answered. He answers her; she
  // gives herself in his place ("Main hoon"). At dawn she reads every name as a memorial, his last,
  // as a blessing; everyone it held goes free and the rain lifts.
  {
    id: 'sequence:ending.c-prelude',
    lengthS: 17,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0.5, do: 'voice', line: 'line:ending-c-1', radio: false },
      { at: 4.5, do: 'voice', line: 'line:ending-c-2', radio: false },
      { at: 11, do: 'voice', line: 'line:sharda-main-hoon', radio: false },
      { at: 16, do: 'fade', to: 1, s: 1 },
    ],
  },
  {
    id: 'sequence:ending.c',
    lengthS: 54,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0, do: 'weather', state: 'clear', blendS: 30 },
      { at: 0.5, do: 'voice', line: 'line:ending-c-3', radio: true },
      { at: 4, do: 'memory', on: true, living: false, lamps: false, fadeS: 36 },
      ...[
        'line:register-1',
        'line:register-2',
        'line:register-3',
        'line:register-4',
        'line:register-5',
        'line:register-6',
        'line:register-7',
        'line:register-8',
      ].map((line, i) => ({ at: 7.8 + i * 3.6, do: 'voice', line, radio: true })),
      { at: 39, do: 'voice', line: 'line:ending-c-4', radio: true },
      { at: 48, do: 'fade', to: 1, s: 5 },
    ],
  },
  // The secret, "Haan": he answered the Nishi in the silence. Short and horrible; no dawn.
  {
    id: 'sequence:ending.secret',
    lengthS: 9,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0.2, do: 'voice', line: 'line:ending-secret-1', radio: false },
      { at: 1.6, do: 'sound', sound: 'synth:stinger-hit', gain: 1.2 },
      { at: 2, do: 'voice', line: 'line:ending-secret-2', radio: false },
      { at: 2.2, do: 'fade', to: 1, s: 4 },
    ],
  },
  {
    id: 'sequence:test.sample',
    lengthS: 5,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0, do: 'slow', scale: 0.5 },
      // A glance down the road north of the dhaba, eased there, never taken from his eyes.
      { at: 0.2, do: 'look', target: { poi: 'poi:dhaba', at: [0, 1.6, -25] }, s: 1.5 },
      { at: 0.5, do: 'voice', line: 'line:test-hurry-up', radio: true },
      { at: 1, do: 'weather', state: 'drizzle', blendS: 4 },
      { at: 2, do: 'fade', to: 0.85, s: 1 },
      { at: 3.2, do: 'time', hhmm: '21:00' },
      { at: 3.3, do: 'note', note: 'note:any.second-call' },
      { at: 3.4, do: 'fade', to: 0, s: 1 },
      { at: 4.6, do: 'setFlag', flag: 'flag:test.sequence-done' },
      { at: 4.6, do: 'slow', scale: 1 },
      { at: 4.6, do: 'director', lock: false },
    ],
  },
]);
