import type { TriggerDef } from '../schemas/narrative.schema';
import { TriggersSchema } from '../schemas/narrative.schema';

/**
 * The story's triggers (P15.2): places, looks, hours, conditions and events that move the story.
 * The skeleton's few; P16–P17 add each night's. One of each kind, so every kind is exercised.
 */
/**
 * Night 2's phones (P16.6, GDD §4: "a phones-ringing set piece across town"): from 22:00 every
 * phone in town rings; lifted, each has someone on it. At the bus stand it's Jaiswal, at an
 * impossible hour, telling him to turn around: then the Nishi calls from behind, in his voice.
 */
const n2Phone = (
  place: string,
  poi: string,
  line: string,
  at: readonly [number, number, number],
  after: readonly unknown[] = [],
  spot = 'phone',
) => ({
  id: `trigger:n2.phone-${place}`,
  when: {
    kind: 'event',
    match: { event: 'interactable:used', where: { id: `${poi}/interactable:${spot}` } },
  },
  conditions: {
    all: [
      { chapter: 'n2' },
      { time: { from: '22:00', until: '23:30' } },
      { not: { flag: `flag:n2.phone-${place}` } },
    ],
  },
  actions: [
    { do: 'setFlag', flag: `flag:n2.phone-${place}` },
    { do: 'voice', line, radio: true, from: { poi, at } },
    ...after,
  ],
});

/** A spot used (`<poi>/interactable:<id>`): a trigger's event. */
const used = (poi: string, spot: string) => ({
  kind: 'event',
  match: { event: 'interactable:used', where: { id: `${poi}/interactable:${spot}` } },
});
/** A marker of a POI's prefab (P17): voices and areas by the POI builders' contract ids. */
const at = (poi: string, marker: string, dy = 1.4) => ({ poi, marker, at: [0, dy, 0] });

/**
 * Night 3 (P17.1, GDD §4 "Kothi"): Dinesh behind his door, the locked room and its ledger, the
 * Thakur's reels, the tapes, the baoli's valves and Kamini, the lullaby's rule, the payal, the
 * broadcast that reads Dinesh. Places are brief P17-T1's markers.
 */
const NIGHT3 = [
  {
    id: 'trigger:n3.dusk',
    when: { kind: 'event', match: { event: 'chapter:started', where: { id: 'n3' } } },
    actions: [{ do: 'note', note: 'note:n3.dusk' }],
  },
  {
    id: 'trigger:n3.arrive',
    when: { kind: 'enter', area: { poi: 'poi:haveli', radiusM: 32 } },
    conditions: { chapter: 'n3' },
    actions: [
      { do: 'setFlag', flag: 'flag:n3.arrived' },
      { do: 'sequence', sequence: 'sequence:n3.arrive' },
    ],
  },
  // At his door: he hears someone and pleads; after his tape, he asks Sharda's forgiveness.
  {
    id: 'trigger:n3.dinesh-door',
    when: { kind: 'enter', area: { poi: 'poi:haveli', marker: 'dinesh-door', radiusM: 3 } },
    conditions: { all: [{ chapter: 'n3' }, { not: { flag: 'flag:n3.dinesh-gone' } }] },
    once: false,
    cooldownS: 60,
    actions: [
      {
        do: 'voice',
        line: 'line:n3-dinesh-wall-2',
        radio: false,
        from: at('poi:haveli', 'dinesh-voice-2'),
      },
    ],
  },
  {
    id: 'trigger:n3.dinesh-sorry',
    when: { kind: 'enter', area: { poi: 'poi:haveli', marker: 'dinesh-door', radiusM: 3 } },
    conditions: {
      all: [
        { chapter: 'n3' },
        { flag: 'flag:n3.dinesh-tape' },
        { not: { flag: 'flag:n3.dinesh-gone' } },
      ],
    },
    actions: [
      {
        do: 'voice',
        line: 'line:n3-dinesh-wall-4',
        radio: false,
        from: at('poi:haveli', 'dinesh-voice-2'),
      },
    ],
  },
  // Late, the radio somewhere in the house: he begs it off; near midnight he goes calm.
  {
    id: 'trigger:n3.dinesh-late',
    when: { kind: 'time', from: '22:00', until: '23:25' },
    conditions: {
      all: [
        { chapter: 'n3' },
        { flag: 'flag:n3.arrived' },
        { not: { flag: 'flag:n3.dinesh-gone' } },
      ],
    },
    actions: [
      {
        do: 'voice',
        line: 'line:n3-dinesh-wall-3',
        radio: false,
        from: at('poi:haveli', 'dinesh-voice-3'),
      },
    ],
  },
  {
    id: 'trigger:n3.dinesh-calm',
    when: { kind: 'time', from: '23:30', until: '23:55' },
    conditions: { all: [{ chapter: 'n3' }, { not: { flag: 'flag:n3.dinesh-gone' } }] },
    actions: [
      {
        do: 'voice',
        line: 'line:n3-dinesh-wall-5',
        radio: false,
        from: at('poi:haveli', 'dinesh-voice-2'),
      },
    ],
  },
  // The baithak's plaque: the famine year (the combination's clue).
  {
    id: 'trigger:n3.plaque',
    when: { kind: 'enter', area: { poi: 'poi:haveli', marker: 'plaque', radiusM: 1.6 } },
    actions: [{ do: 'note', note: 'note:n3.plaque' }],
  },
  {
    id: 'trigger:n3.prayer-open',
    when: { kind: 'flag', condition: { flag: 'flag:n3.prayer-open' } },
    actions: [{ do: 'note', note: 'note:n3.prayer-open' }],
  },
  // The ledger on its lectern, read where it lies (tale 13).
  {
    id: 'trigger:n3.ledger',
    when: used('poi:haveli', 'ledger'),
    once: false,
    cooldownS: 2,
    actions: [{ do: 'read', document: 'doc:pact-ledger' }],
  },
  {
    id: 'trigger:n3.ledger-read',
    when: { kind: 'flag', condition: { flag: 'flag:n3.ledger-read' } },
    actions: [{ do: 'note', note: 'note:n3.ledger' }],
  },
  {
    id: 'trigger:n3.reels',
    when: used('poi:haveli', 'reel-player'),
    actions: [{ do: 'sequence', sequence: 'sequence:n3.reels' }],
  },
  {
    id: 'trigger:n3.cook-tape',
    when: used('poi:haveli', 'kitchen-tape'),
    actions: [{ do: 'sequence', sequence: 'sequence:any.cook-tape' }],
  },
  {
    id: 'trigger:n3.dinesh-tape',
    when: used('poi:haveli', 'dinesh-tape'),
    actions: [{ do: 'sequence', sequence: 'sequence:n3.dinesh-tape' }],
  },
  // The payal, found beside the ledger: Kamini's girl's.
  {
    id: 'trigger:n3.payal-found',
    when: { kind: 'event', match: { event: 'item:picked', where: { itemId: 'item:payal' } } },
    actions: [
      { do: 'voice', line: 'line:n3-vikram-payal', radio: false },
      { do: 'note', note: 'note:n3.payal' },
    ],
  },
  // The baoli: the valves, a landing at a time; the steps under the water are too deep.
  {
    id: 'trigger:n3.baoli-top',
    when: { kind: 'enter', area: { poi: 'poi:baoli', marker: 'top', radiusM: 3 } },
    actions: [{ do: 'note', note: 'note:n3.valves' }],
  },
  {
    id: 'trigger:n3.too-deep',
    when: { kind: 'enter', area: { poi: 'poi:baoli', marker: 'flight-1', radiusM: 1.2 } },
    conditions: { not: { flag: 'flag:n3.valve-1' } },
    actions: [{ do: 'note', note: 'note:n3.too-deep' }],
  },
  ...([1, 2, 3] as const).map((n) => ({
    id: `trigger:n3.valve-${n}`,
    when: used('poi:baoli', `valve-${n}`),
    conditions: { not: { flag: `flag:n3.valve-${n}` } },
    actions: [{ do: 'sequence', sequence: `sequence:n3.valve-${n}` }],
  })),
  // The floor drained at night: Kamini rises, unless she has her daughter's payal back.
  {
    id: 'trigger:n3.kamini-rise',
    when: { kind: 'flag', condition: { flag: 'flag:n3.valve-3' } },
    conditions: {
      all: [
        { not: { flag: 'flag:n3.kamini-pacified' } },
        { time: { from: '19:30', until: '04:30' } },
      ],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:n3.kamini-rise' }],
  },
  {
    id: 'trigger:n3.third-call',
    when: { kind: 'flag', condition: { flag: 'flag:n3.lullaby-heard' } },
    actions: [{ do: 'sequence', sequence: 'sequence:n3.third-call' }],
  },
  {
    id: 'trigger:n3.offering',
    when: used('poi:baoli', 'offering'),
    conditions: {
      all: [
        { item: 'item:payal' },
        { item: 'item:diya-filled' },
        { item: 'item:matches' },
        { not: { flag: 'flag:n3.kamini-pacified' } },
      ],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:n3.pacify' }],
  },
  // The broadcast reads Dinesh: his scream upstairs; his door stands open after.
  {
    id: 'trigger:n3.dinesh-taken',
    when: { kind: 'event', match: { event: 'broadcast:started', where: { night: 3 } } },
    actions: [{ do: 'sequence', sequence: 'sequence:n3.dinesh-taken' }],
  },
];

/**
 * Night 4 (P17.2–P17.3, GDD §4 "Kaal Ghat"): the iron bridge, the ghat's pack and fire, the Vetala
 * in the bargad and the memory it shows him, the register loop's gap after it. Places are brief
 * P17-T2's markers.
 */
const NIGHT4 = [
  {
    id: 'trigger:n4.dusk',
    when: { kind: 'event', match: { event: 'chapter:started', where: { id: 'n4' } } },
    actions: [{ do: 'note', note: 'note:n4.dusk' }],
  },
  {
    id: 'trigger:n4.bridge',
    when: { kind: 'enter', area: { poi: 'poi:iron-bridge', radiusM: 10 } },
    conditions: { night: { min: 4 } },
    actions: [
      { do: 'setFlag', flag: 'flag:n4.bridge' },
      { do: 'note', note: 'note:n4.bridge' },
    ],
  },
  {
    id: 'trigger:n4.arrive',
    when: { kind: 'enter', area: { poi: 'poi:kaal-ghat', radiusM: 34 } },
    conditions: { chapter: 'n4' },
    actions: [{ do: 'setFlag', flag: 'flag:n4.arrived' }],
  },
  // On the terrace after dark: the pack (once; the Director's own packs come after).
  {
    id: 'trigger:n4.pack',
    when: { kind: 'enter', area: { poi: 'poi:kaal-ghat', marker: 'terrace', radiusM: 12 } },
    conditions: {
      all: [
        { chapter: 'n4' },
        { time: { from: '20:00', until: '04:30' } },
        { not: { flag: 'flag:n4.memory-done' } },
      ],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:n4.pack' }],
  },
  {
    id: 'trigger:n4.mashaal',
    when: { kind: 'event', match: { event: 'mashaal:lit' } },
    actions: [
      { do: 'setFlag', flag: 'flag:n4.mashaal-lit' },
      { do: 'note', note: 'note:n4.mashaal' },
    ],
  },
  {
    id: 'trigger:n4.mashaal-burnt',
    when: { kind: 'event', match: { event: 'mashaal:burnt' } },
    actions: [{ do: 'note', note: 'note:n4.mashaal-burnt' }],
  },
  {
    id: 'trigger:n4.reveal',
    when: { kind: 'enter', area: { poi: 'poi:kaal-ghat', marker: 'bargad', radiusM: 3 } },
    conditions: {
      all: [
        { chapter: 'n4' },
        { time: { from: '19:30', until: '23:50' } },
        { not: { flag: 'flag:n4.vetala-seen' } },
      ],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:n4.reveal' }],
  },
  {
    id: 'trigger:n4.gap',
    when: {
      kind: 'event',
      match: { event: 'radio:tuned', where: { stationId: 'station:register' } },
    },
    conditions: { all: [{ flag: 'flag:n4.memory-done' }, { not: { flag: 'flag:n4.gap-heard' } }] },
    actions: [{ do: 'sequence', sequence: 'sequence:n4.gap' }],
  },
];

/**
 * Night 5 (P17.4, GDD §4 "Aadhi Raat"): home and its keepsakes, the station's keys and the wicket,
 * the generator, the climb and its top, the studio. Places are brief P17-T3's markers.
 */
const NIGHT5 = [
  {
    id: 'trigger:n5.dusk',
    when: { kind: 'event', match: { event: 'chapter:started', where: { id: 'n5' } } },
    actions: [{ do: 'note', note: 'note:n5.dusk' }],
  },
  {
    id: 'trigger:n5.home',
    when: { kind: 'enter', area: { poi: 'poi:staff-quarters', marker: 'negi-home', radiusM: 2.5 } },
    conditions: { night: { min: 5 } },
    actions: [{ do: 'sequence', sequence: 'sequence:n5.home' }],
  },
  {
    id: 'trigger:n5.keys',
    when: {
      kind: 'event',
      match: { event: 'item:picked', where: { itemId: 'item:key-relay-gate' } },
    },
    actions: [{ do: 'note', note: 'note:n5.keys' }],
  },
  {
    id: 'trigger:n5.marks',
    when: used('poi:staff-quarters', 'height-marks'),
    once: false,
    cooldownS: 6,
    actions: [{ do: 'sequence', sequence: 'sequence:n5.marks' }],
  },
  {
    id: 'trigger:n5.birthday-tape',
    when: used('poi:staff-quarters', 'birthday-tape'),
    actions: [{ do: 'sequence', sequence: 'sequence:n5.birthday-tape' }],
  },
  {
    id: 'trigger:n5.engineer-tape',
    when: used('poi:relay-station', 'engineer-tape'),
    actions: [{ do: 'sequence', sequence: 'sequence:any.engineer-tape' }],
  },
  {
    id: 'trigger:n5.wicket',
    when: {
      kind: 'event',
      match: { event: 'door:unlocked', where: { id: 'poi:relay-station/door:wicket' } },
    },
    actions: [{ do: 'setFlag', flag: 'flag:n5.inside' }],
  },
  {
    id: 'trigger:n5.fuel',
    when: used('poi:relay-station', 'fuel-tank'),
    conditions: { all: [{ item: 'item:diesel' }, { not: { flag: 'flag:n5.fuel' } }] },
    actions: [{ do: 'sequence', sequence: 'sequence:n5.fuel' }],
  },
  {
    id: 'trigger:n5.power',
    when: { kind: 'flag', condition: { flag: 'flag:n5.power' } },
    actions: [{ do: 'sequence', sequence: 'sequence:n5.generator' }],
  },
  {
    id: 'trigger:n5.climb',
    when: { kind: 'event', match: { event: 'ladder:entered' } },
    conditions: { all: [{ chapter: 'n5' }, { not: { flag: 'flag:n5.climbed' } }] },
    actions: [{ do: 'sequence', sequence: 'sequence:n5.climb' }],
  },
  {
    id: 'trigger:n5.mast-top',
    when: { kind: 'event', match: { event: 'ladder:top' } },
    conditions: { chapter: 'n5' },
    actions: [{ do: 'sequence', sequence: 'sequence:n5.mast-top' }],
  },
  // Into the studio with the power on, however he came (the mast's top sends him there; a
  // player who walks in first finds it too): the mic is live, ON AIR lit.
  {
    id: 'trigger:n5.studio',
    when: { kind: 'enter', area: { poi: 'poi:relay-station', marker: 'studio', radiusM: 2.5 } },
    conditions: {
      all: [{ chapter: 'n5' }, { flag: 'flag:n5.power' }, { not: { flag: 'flag:n5.studio' } }],
    },
    actions: [
      { do: 'setFlag', flag: 'flag:n5.studio' },
      { do: 'note', note: 'note:n5.studio' },
    ],
  },
];

/**
 * The endings' own hands (P17.5): A, "Meri", is reached by pulling the transmitter's switch while
 * it reads; B, "Uski", by reading the new names into her microphone. Each cuts its prelude short.
 */
const ENDING_HANDS = [
  {
    id: 'trigger:end.a-sabotage',
    when: used('poi:relay-station', 'transmitter'),
    conditions: {
      all: [
        { flag: 'flag:n5.final-answer', is: 'meri' },
        { not: { flag: 'flag:ending.a-sabotaged' } },
      ],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:ending.a-throat', interrupt: true }],
  },
  {
    id: 'trigger:end.b-read',
    when: used('poi:relay-station', 'mic'),
    conditions: {
      all: [{ flag: 'flag:n5.final-answer', is: 'uski' }, { not: { flag: 'flag:ending.b-read' } }],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:ending.b-read', interrupt: true }],
  },
];

export const TRIGGERS: readonly TriggerDef[] = TriggersSchema.parse([
  // P17.6: the bride's tape at the mandap (tale 15); the Talkies' projector.
  {
    id: 'trigger:any.bride-tape',
    when: used('poi:bazaar', 'bride-tape'),
    actions: [{ do: 'sequence', sequence: 'sequence:any.bride-tape' }],
  },
  {
    id: 'trigger:any.projector',
    when: used('poi:talkies', 'projector'),
    once: false,
    cooldownS: 30,
    actions: [{ do: 'sequence', sequence: 'sequence:any.projector' }],
  },
  ...NIGHT3,
  ...NIGHT4,
  ...NIGHT5,
  ...ENDING_HANDS,
  n2Phone('dhaba', 'poi:dhaba', 'line:n2-phones-3', [13.17, 1.2, 20.58]),
  n2Phone('talkies', 'poi:talkies', 'line:n2-phones-1', [8.65, 1.2, -15]),
  n2Phone(
    'bus',
    'poi:bus-stand',
    'line:n2-phones-4',
    [10.35, 1.2, 10.45],
    [{ do: 'sequence', sequence: 'sequence:n2.jaiswal-nishi' }],
  ),
  n2Phone('phc', 'poi:phc-hostel', 'line:n2-phones-5', [-10.85, 1.2, 10.85]),
  n2Phone('post', 'poi:post-exchange', 'line:n2-phones-2', [-14.85, 1.2, 8.55], [], 'phone-2'),
  // Night 2 at the post office and exchange (P16.4, P16.6). The sacks of letters to Aadhi Raat.
  {
    id: 'trigger:n2.sacks',
    when: {
      kind: 'event',
      match: { event: 'interactable:used', where: { id: 'poi:post-exchange/interactable:sacks' } },
    },
    actions: [
      { do: 'setFlag', flag: 'flag:n2.letters-found' },
      { do: 'note', note: 'note:n2.letters' },
    ],
  },
  // The board: the headset on, then line 1 (the station, its drop fallen), then the dhaba (23).
  {
    id: 'trigger:n2.headset',
    when: {
      kind: 'event',
      match: {
        event: 'interactable:used',
        where: { id: 'poi:post-exchange/interactable:headset' },
      },
    },
    conditions: { not: { flag: 'flag:n2.call-1986' } },
    actions: [{ do: 'setFlag', flag: 'flag:n2.headset' }],
  },
  // Every plug clicks home; only the right ones connect.
  {
    id: 'trigger:any.jack-click',
    when: { kind: 'event', match: { event: 'interactable:used', where: { tag: 'jack' } } },
    once: false,
    actions: [
      {
        do: 'sound',
        sound: 'sfx/click-metal-01',
        from: { poi: 'poi:post-exchange', at: [-12.3, 4.4, 8.5] },
      },
    ],
  },
  {
    id: 'trigger:n2.jack-1',
    when: {
      kind: 'event',
      match: { event: 'interactable:used', where: { id: 'poi:post-exchange/interactable:jack-1' } },
    },
    conditions: {
      all: [{ flag: 'flag:n2.headset' }, { not: { flag: 'flag:n2.call-1986' } }],
    },
    once: false,
    cooldownS: 4,
    actions: [
      { do: 'setFlag', flag: 'flag:n2.line-1' },
      {
        do: 'voice',
        line: 'line:n2-operator-1',
        radio: true,
        from: { poi: 'poi:post-exchange', at: [-12.3, 4.9, 8.5] },
      },
    ],
  },
  {
    id: 'trigger:n2.jack-23',
    when: {
      kind: 'event',
      match: {
        event: 'interactable:used',
        where: { id: 'poi:post-exchange/interactable:jack-23' },
      },
    },
    conditions: {
      all: [{ flag: 'flag:n2.line-1' }, { not: { flag: 'flag:n2.call-1986' } }],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:n2.call-1986' }],
  },
  // Bhola's last call: the exchange's own phone, once the night is late.
  {
    id: 'trigger:n2.bhola-call',
    when: {
      kind: 'event',
      match: {
        event: 'interactable:used',
        where: { id: 'poi:post-exchange/interactable:phone-1' },
      },
    },
    conditions: {
      all: [
        { chapter: 'n2' },
        { time: { from: '23:00', until: '23:59' } },
        { not: { flag: 'flag:n2.bhola-call' } },
      ],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:n2.bhola-call' }],
  },
  // The broadcast's outro reads him away: mid-call if he was on the line; gone either way.
  {
    id: 'trigger:n2.bhola-gone-call',
    when: { kind: 'event', match: { event: 'broadcast:ended', where: { night: 2 } } },
    conditions: { flag: 'flag:n2.bhola-call' },
    actions: [{ do: 'sequence', sequence: 'sequence:n2.bhola-gone' }],
  },
  {
    id: 'trigger:n2.bhola-gone',
    when: { kind: 'event', match: { event: 'broadcast:ended', where: { night: 2 } } },
    conditions: { not: { flag: 'flag:n2.bhola-call' } },
    actions: [
      { do: 'setFlag', flag: 'flag:n2.bhola-gone' },
      { do: 'note', note: 'note:n2.bhola-gone' },
    ],
  },
  // The Prologue (P16.1, GDD §4 "Sanket"): the jeep dies at the barricade, the walk past Gurnam's
  // running truck to Bhola's dhaba, the phone, Bhola through his door, the radio, the shrine, the
  // first Nishi, sleep. Points are POI-relative on world axes (the dhaba's frame is turned 180°).
  {
    id: 'trigger:prologue.breakdown',
    when: { kind: 'event', match: { event: 'chapter:started', where: { id: 'prologue' } } },
    conditions: { flag: 'flag:story.begun' },
    actions: [{ do: 'sequence', sequence: 'sequence:prologue.breakdown' }],
  },
  // Dusk turns to dark on the walk: the torch.
  {
    id: 'trigger:prologue.torch',
    when: { kind: 'time', from: '18:40', until: '21:00' },
    conditions: { chapter: 'prologue' },
    actions: [{ do: 'hint', actions: ['flashlight'] }],
  },
  {
    id: 'trigger:prologue.truck',
    when: { kind: 'enter', area: { poi: 'poi:dhaba', at: [25, 22], radiusM: 12 } },
    conditions: { chapter: 'prologue' },
    actions: [{ do: 'voice', line: 'line:prologue-vikram-truck', radio: false }],
  },
  // The cab radio, playing to no one whenever he comes near.
  {
    id: 'trigger:prologue.truck-radio',
    when: { kind: 'enter', area: { poi: 'poi:dhaba', at: [26, 22], radiusM: 15 } },
    conditions: { chapter: 'prologue' },
    once: false,
    cooldownS: 30,
    actions: [
      {
        do: 'voice',
        line: 'line:prologue-truck-radio',
        radio: true,
        from: { poi: 'poi:dhaba', at: [27.4, 2, 23] },
      },
    ],
  },
  // Gurnam's cassette in the deck (tale 1).
  {
    id: 'trigger:prologue.gurnam-tape',
    when: {
      kind: 'event',
      match: { event: 'interactable:used', where: { id: 'poi:dhaba/interactable:truck-tape' } },
    },
    actions: [{ do: 'sequence', sequence: 'sequence:prologue.gurnam-tape' }],
  },
  // He reaches the dhaba (the phone starts ringing: `content/audio/loops.ts`).
  {
    id: 'trigger:prologue.arrive-dhaba',
    when: { kind: 'enter', area: { poi: 'poi:dhaba', radiusM: 30 } },
    conditions: { chapter: 'prologue' },
    actions: [{ do: 'setFlag', flag: 'flag:prologue.arrived' }],
  },
  {
    id: 'trigger:prologue.arrived-note',
    when: { kind: 'flag', condition: { flag: 'flag:prologue.arrived' } },
    actions: [
      { do: 'note', note: 'note:prologue.barricade' },
      { do: 'hint', actions: ['journal'] },
    ],
  },
  // He lifts the ringing phone: Jaiswal from Dehradun.
  {
    id: 'trigger:prologue.phone',
    when: {
      kind: 'event',
      match: { event: 'interactable:used', where: { id: 'poi:dhaba/interactable:phone' } },
    },
    conditions: {
      all: [{ chapter: 'prologue' }, { not: { flag: 'flag:prologue.call-done' } }],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:prologue.jaiswal' }],
  },
  // The call over, Bhola wakes behind his door.
  {
    id: 'trigger:prologue.bhola',
    when: { kind: 'flag', condition: { flag: 'flag:prologue.call-done' } },
    conditions: { chapter: 'prologue' },
    actions: [{ do: 'sequence', sequence: 'sequence:prologue.bhola' }],
  },
  {
    id: 'trigger:prologue.radio-taken',
    when: {
      kind: 'event',
      match: { event: 'item:picked', where: { itemId: 'item:radio' } },
    },
    conditions: { chapter: 'prologue' },
    actions: [
      { do: 'setFlag', flag: 'flag:prologue.radio-given' },
      { do: 'hint', actions: ['inventory'] },
    ],
  },
  // Bhola's rules, once he's told the story and the radio is in hand.
  {
    id: 'trigger:prologue.rules',
    when: {
      kind: 'flag',
      condition: {
        all: [{ flag: 'flag:prologue.bhola-talked' }, { flag: 'flag:prologue.radio-given' }],
      },
    },
    conditions: { chapter: 'prologue' },
    actions: [{ do: 'sequence', sequence: 'sequence:prologue.rules' }],
  },
  // First found on the dial: the dead station's ident.
  {
    id: 'trigger:prologue.tuned',
    when: {
      kind: 'event',
      match: { event: 'radio:tuned', where: { stationId: 'station:jan-vani-ident' } },
    },
    actions: [{ do: 'sequence', sequence: 'sequence:prologue.signal' }],
  },
  {
    id: 'trigger:prologue.shrine-lit',
    when: {
      kind: 'event',
      match: { event: 'shrine:lit', where: { poi: 'poi:sthaan-old-road' } },
    },
    actions: [{ do: 'setFlag', flag: 'flag:prologue.shrine-lit' }],
  },
  // Back from the shrine to the dhaba's verandah: the first Nishi, scripted and spared.
  {
    id: 'trigger:prologue.nishi',
    when: { kind: 'enter', area: { poi: 'poi:dhaba', at: [8, 18], radiusM: 7 } },
    conditions: {
      all: [
        { chapter: 'prologue' },
        { flag: 'flag:prologue.shrine-lit' },
        { not: { flag: 'flag:prologue.nishi-survived' } },
      ],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:prologue.nishi' }],
  },
  // Sleep on the hall's bench: the night passes (the Prologue's end: Night 1's card).
  {
    id: 'trigger:prologue.rest',
    when: {
      kind: 'event',
      match: { event: 'interactable:used', where: { id: 'poi:dhaba/interactable:bench' } },
    },
    conditions: { all: [{ chapter: 'prologue' }, { flag: 'flag:prologue.nishi-survived' }] },
    actions: [{ do: 'setFlag', flag: 'flag:prologue.done' }],
  },
  // His door tried while he's behind it: Bhola won't open it after dark.
  {
    id: 'trigger:any.bhola-door',
    when: {
      kind: 'event',
      match: { event: 'door:locked', where: { id: 'poi:dhaba/door:back-room' } },
    },
    conditions: {
      all: [{ flag: 'flag:story.begun' }, { not: { flag: 'flag:n2.bhola-gone' } }],
    },
    once: false,
    cooldownS: 20,
    actions: [
      {
        do: 'voice',
        line: 'line:prologue-bhola-door',
        radio: false,
        from: { poi: 'poi:dhaba', at: [7.4, 1.5, 26.43] },
      },
    ],
  },
  // Night 1 (P16.3, GDD §4 "Shor"). Bhola on the CB at dusk.
  {
    id: 'trigger:n1.cb-hello',
    when: { kind: 'event', match: { event: 'chapter:started', where: { id: 'n1' } } },
    actions: [{ do: 'sequence', sequence: 'sequence:n1.dusk' }],
  },
  // The relay station's gate, chained (at the service road's end). Night 1's only: Bhola is on
  // the CB in it (read away on Night 2), and on Night 5 the gate is his to open (P17.4).
  {
    id: 'trigger:n1.relay-gate',
    when: { kind: 'enter', area: { poi: 'poi:relay-station', at: [-40, -14], radiusM: 10 } },
    conditions: { chapter: 'n1' },
    actions: [
      { do: 'note', note: 'note:n1.gate-chained' },
      { do: 'setFlag', flag: 'flag:n1.gate-seen' },
      { do: 'sequence', sequence: 'sequence:n1.gate' },
    ],
  },
  // The bazaar transformer's fuse box: without wire, a burnt carrier; with it, the power back.
  {
    id: 'trigger:n1.fuse-blown',
    when: {
      kind: 'event',
      match: { event: 'interactable:used', where: { id: 'poi:bazaar/interactable:fuse-box' } },
    },
    conditions: {
      all: [{ not: { item: 'item:fuse-wire' } }, { not: { flag: 'flag:n1.fuse-fixed' } }],
    },
    once: false,
    cooldownS: 8,
    actions: [
      { do: 'note', note: 'note:n1.fuse-blown' },
      { do: 'setFlag', flag: 'flag:n1.fuse-seen' },
    ],
  },
  {
    id: 'trigger:n1.fuse-fixed',
    when: {
      kind: 'event',
      match: { event: 'interactable:used', where: { id: 'poi:bazaar/interactable:fuse-box' } },
    },
    conditions: {
      all: [{ item: 'item:fuse-wire' }, { not: { flag: 'flag:n1.fuse-fixed' } }],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:n1.fuse' }],
  },
  // Coming down the forest shortcut from the gate: the first Chudail (teaches hiding).
  {
    id: 'trigger:n1.chudail',
    when: { kind: 'enter', area: { poi: 'poi:shortcut', radiusM: 14 } },
    conditions: {
      all: [
        { chapter: 'n1' },
        { flag: 'flag:n1.gate-seen' },
        { not: { flag: 'flag:n1.chudail-met' } },
        { time: { from: '19:30', until: '23:50' } },
      ],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:n1.chudail' }],
  },
  // Bisht's cassette in his shop's two-in-one (tale 10, P16.7).
  {
    id: 'trigger:n1.bisht-tape',
    when: {
      kind: 'event',
      match: { event: 'interactable:used', where: { id: 'poi:bazaar/interactable:tape-deck' } },
    },
    actions: [{ do: 'sequence', sequence: 'sequence:any.bisht-tape' }],
  },
  // Half an hour to midnight: Bhola again.
  {
    id: 'trigger:n1.cb-midnight',
    when: { kind: 'time', from: '23:30', until: '23:55' },
    conditions: { night: { min: 1, max: 1 } },
    actions: [{ do: 'voice', line: 'line:n1-bhola-cb-5', radio: true }],
  },
  // The broadcast read his name: Bhola, before the riddle.
  {
    id: 'trigger:n1.bhola-name',
    when: { kind: 'event', match: { event: 'broadcast:ended', where: { night: 1 } } },
    actions: [{ do: 'sequence', sequence: 'sequence:n1.bhola-name' }],
  },
  // Night 2 (P16.5): his own file at the PHC, read.
  {
    id: 'trigger:n2.file',
    when: { kind: 'flag', condition: { flag: 'flag:n2.file-read' } },
    actions: [{ do: 'voice', line: 'line:n2-vikram-file', radio: false }],
  },
  // Inside the PHC's morgue at night: the Pishach come from behind it (the beam, the salt).
  {
    id: 'trigger:n2.morgue',
    when: { kind: 'enter', area: { poi: 'poi:phc-hostel', at: [-18, 23.5], radiusM: 2.6 } },
    conditions: {
      all: [
        { chapter: 'n2' },
        { not: { flag: 'flag:n2.morgue-done' } },
        { time: { from: '19:00', until: '04:59' } },
      ],
    },
    actions: [{ do: 'sequence', sequence: 'sequence:n2.morgue' }],
  },
  // The mast's red lights blinking with no power, seen from anywhere across the valley at night.
  {
    id: 'trigger:n1.mast-lights',
    when: {
      kind: 'look-at',
      target: { poi: 'poi:relay-station', at: [0, 60, 0] },
      withinDeg: 6,
      maxM: 1300,
      holdS: 1,
    },
    conditions: { all: [{ night: { min: 1 } }, { time: { from: '19:00', until: '05:00' } }] },
    actions: [{ do: 'note', note: 'note:n1.mast-lights' }],
  },
  // An hour before the broadcast, he writes down the rule (GDD §2.4 rule 1).
  {
    id: 'trigger:n1.ears-rule',
    when: { kind: 'time', from: '23:00', until: '23:55' },
    conditions: { night: { min: 1, max: 1 } },
    actions: [{ do: 'note', note: 'note:any.ears' }],
  },
  // After the first Nishi he survives, the lullaby's rule (GDD §7.9).
  {
    id: 'trigger:any.second-call',
    when: { kind: 'event', match: { event: 'nishi:ended', where: { how: 'survived' } } },
    actions: [{ do: 'note', note: 'note:any.second-call' }],
  },
]);
