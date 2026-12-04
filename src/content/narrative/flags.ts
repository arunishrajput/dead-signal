import type { FlagDef } from '../schemas/narrative.schema';

/**
 * Every story flag (P15.1, CONVENTIONS §1 `flag:<area>.<name>`): the typed key set. Conditions,
 * objectives and triggers may only name these (a content test checks); `setStoryFlag` takes a
 * `FlagKey`. Per-night flags repeat for nights 1–5; the Prologue's and the endings' are their own.
 */
export const FLAG_DEFS = {
  // P11.5: the payal's hidden name, found by turning it close in the examine view.
  'flag:item.payal-inscription': { kind: 'boolean', note: 'लाडो · १९७९ found inside the payal' },

  // The Prologue (GDD §4 "Sanket").
  'flag:prologue.arrived': { kind: 'boolean', note: 'reached Bhola Dhaba' },
  'flag:prologue.phone-answered': { kind: 'boolean', note: 'answered the PCO phone (Jaiswal)' },
  'flag:prologue.call-done': { kind: 'boolean', note: "Jaiswal's call is over (Bhola wakes)" },
  'flag:prologue.bhola-talked': {
    kind: 'boolean',
    note: 'Bhola told the Shravan curse through his door',
  },
  'flag:prologue.radio-given': { kind: 'boolean', note: "Bhola gave Vikram the Negis' transistor" },
  'flag:prologue.radio-done': {
    kind: 'boolean',
    note: "Bhola's rules told (tune to 1008, cover your ears, never turn), the shrine asked",
  },
  'flag:prologue.tuned': { kind: 'boolean', note: 'he found 1008 kHz on the dial' },
  'flag:prologue.shrine-lit': { kind: 'boolean', note: "lit the junction's Deep Sthaan" },
  'flag:prologue.nishi-survived': { kind: 'boolean', note: 'the first, scripted Nishi call' },
  'flag:prologue.done': { kind: 'boolean', note: 'the Prologue is over (Vikram sleeps)' },

  // Each night (GDD §4): the broadcast heard to its end, the riddle answered (right or not), the
  // player's own name heard with ears open (GDD §2.4 rule 1).
  'flag:n1.gate-seen': { kind: 'boolean', note: 'reached the relay station’s chained gate' },
  'flag:n1.fuse-seen': { kind: 'boolean', note: 'found the transformer’s fuse burnt through' },
  'flag:n1.fuse-fixed': {
    kind: 'boolean',
    note: 'rewired the transformer’s fuse: power in the bazaar',
  },
  'flag:n1.chudail-met': { kind: 'boolean', note: 'the first Chudail, on the forest shortcut' },
  'flag:n1.spared': {
    kind: 'boolean',
    note: 'the Chudail caught him once on Night 1 and let go (P18.7: the first catch spares)',
  },
  'flag:n1.broadcast-done': { kind: 'boolean', note: "Night 1's broadcast is over" },
  'flag:n1.name-heard': { kind: 'boolean', note: 'heard "Vikram Negi" on Night 1' },
  'flag:n1.riddle-open': {
    kind: 'boolean',
    note: 'Riddle 1 is asked and its words are on the dial',
  },
  'flag:n1.riddle-done': { kind: 'boolean', note: 'Riddle 1 answered' },
  'flag:n1.riddle-right': { kind: 'boolean', note: 'Riddle 1 answered right (Naam)' },
  'flag:n2.broadcast-done': { kind: 'boolean', note: "Night 2's broadcast is over" },
  'flag:n2.bhola-gone': { kind: 'boolean', note: 'Bhola vanished mid-call at midnight' },
  'flag:n2.file-read': { kind: 'boolean', note: 'read his own PHC file: RECOVERED' },
  'flag:n2.letters-found': { kind: 'boolean', note: 'found the sacks of letters to Aadhi Raat' },
  'flag:n2.headset': { kind: 'boolean', note: 'put on the exchange operator’s headset' },
  'flag:n2.line-1': { kind: 'boolean', note: 'answered the station’s line (1) at the board' },
  'flag:n2.call-1986': { kind: 'boolean', note: 'patched line 1 to the dhaba (23): Sharda, 1986' },
  'flag:n2.bhola-call': { kind: 'boolean', note: 'Bhola’s last call, on the exchange’s phone' },
  'flag:n2.phone-dhaba': { kind: 'boolean', note: 'lifted the dhaba’s ringing phone (Night 2)' },
  'flag:n2.phone-talkies': { kind: 'boolean', note: 'lifted the Talkies’ ringing phone' },
  'flag:n2.phone-bus': { kind: 'boolean', note: 'lifted the bus stand’s ringing phone (Jaiswal)' },
  'flag:n2.phone-phc': { kind: 'boolean', note: 'lifted the PHC’s ringing phone' },
  'flag:n2.phone-post': { kind: 'boolean', note: 'lifted the post office’s ringing phone' },
  'flag:n2.morgue-done': { kind: 'boolean', note: 'the Pishach at the PHC morgue, met and gone' },
  'flag:n2.name-heard': { kind: 'boolean', note: 'heard "Vikram Negi" on Night 2' },
  'flag:n2.riddle-open': {
    kind: 'boolean',
    note: 'Riddle 2 is asked and its words are on the dial',
  },
  'flag:n2.riddle-done': { kind: 'boolean', note: 'Riddle 2 answered' },
  'flag:n2.riddle-right': { kind: 'boolean', note: 'Riddle 2 answered right (Awaaz)' },
  // Night 3 (P17.1, GDD §4 "Kothi"): the haveli, the ledger, the baoli, Kamini, Dinesh.
  'flag:n3.arrived': {
    kind: 'boolean',
    note: 'reached the Rawat haveli (Dinesh through the walls)',
  },
  'flag:n3.prayer-open': {
    kind: 'boolean',
    note: 'set the prayer room’s combination (१९०२): its door opens',
  },
  'flag:n3.ledger-read': {
    kind: 'boolean',
    note: 'read the pact ledger: one name a year since 1902',
  },
  'flag:n3.diary-read': { kind: 'boolean', note: 'read Kamini’s diary (1979)' },
  'flag:n3.reels-heard': {
    kind: 'boolean',
    note: 'heard the Thakur’s reels: the pact, and that it calls only twice',
  },
  'flag:n3.dinesh-tape': { kind: 'boolean', note: 'heard Dinesh’s 1986 office tape' },
  'flag:n3.valve-1': {
    kind: 'boolean',
    note: 'turned the baoli’s first valve: the water to 3.4 m',
  },
  'flag:n3.valve-2': {
    kind: 'boolean',
    note: 'turned the baoli’s second valve: the water to 1.8 m',
  },
  'flag:n3.valve-3': { kind: 'boolean', note: 'turned the baoli’s last valve: the floor dry' },
  'flag:n3.kamini-rose': { kind: 'boolean', note: 'Kamini rose from the drained baoli' },
  'flag:n3.lullaby-heard': {
    kind: 'boolean',
    note: 'heard Sharda’s lullaby at the baoli’s floor: the Third Call rule (GDD §2.4 rule 3)',
  },
  'flag:n3.kamini-pacified': {
    kind: 'boolean',
    note: 'left her daughter’s payal and a lit diya at the baoli’s steps: she never kills now',
  },
  'flag:n3.dinesh-gone': {
    kind: 'boolean',
    note: 'the broadcast read Dinesh: his room stands open',
  },
  'flag:n3.broadcast-done': { kind: 'boolean', note: "Night 3's broadcast is over" },
  'flag:n3.name-heard': { kind: 'boolean', note: 'heard "Vikram Negi" on Night 3' },
  'flag:n3.riddle-open': {
    kind: 'boolean',
    note: 'Riddle 3 is asked and its words are on the dial',
  },
  'flag:n3.riddle-done': { kind: 'boolean', note: 'Riddle 3 answered' },
  'flag:n3.riddle-right': { kind: 'boolean', note: 'Riddle 3 answered right (Saans)' },
  // Night 4 (P17.2–P17.3, GDD §4 "Kaal Ghat"): the bridge, the ghat's fire and pack, the Vetala,
  // the memory of 1986, the register's gap.
  'flag:n4.bridge': { kind: 'boolean', note: 'crossed onto the iron bridge' },
  'flag:n4.arrived': { kind: 'boolean', note: 'reached Kaal Ghat' },
  'flag:n4.mashaal-lit': { kind: 'boolean', note: 'lit a mashaal at the ghat’s smouldering pyre' },
  'flag:n4.pack-met': { kind: 'boolean', note: 'the pack came at him on the ghat' },
  'flag:n4.vetala-seen': {
    kind: 'boolean',
    note: 'the Vetala showed itself in the bargad: “Your mother gave me a town”',
  },
  'flag:n4.memory-done': {
    kind: 'boolean',
    note: 'walked Shravan Amavasya 1986 as a boy and saw her behind the glass',
  },
  'flag:n4.gap-heard': {
    kind: 'boolean',
    note: 'heard the register loop’s gap after the memory: the missing name is his',
  },
  'flag:n4.broadcast-done': { kind: 'boolean', note: "Night 4's broadcast is over" },
  'flag:n4.name-heard': { kind: 'boolean', note: 'heard "Vikram Negi" on Night 4' },
  'flag:n4.riddle-open': {
    kind: 'boolean',
    note: 'Riddle 4 is asked and its words are on the dial',
  },
  'flag:n4.riddle-done': { kind: 'boolean', note: 'Riddle 4 answered' },
  'flag:n4.riddle-right': { kind: 'boolean', note: 'Riddle 4 answered right (Raaz)' },
  // Night 5 (P17.4, GDD §4 "Aadhi Raat"): home, the generator, the climb, the studio.
  'flag:n5.home': { kind: 'boolean', note: 'stood in the Negis’ staff quarter: his home' },
  'flag:n5.marks': { kind: 'boolean', note: 'read his height marks on the doorframe (tale 24)' },
  'flag:n5.birthday-tape': { kind: 'boolean', note: 'played his mother’s birthday tape' },
  'flag:n5.inside': { kind: 'boolean', note: 'through the wicket into the station' },
  'flag:n5.fuel': { kind: 'boolean', note: 'poured the diesel into the generator’s tank' },
  'flag:n5.power': { kind: 'boolean', note: 'the generator caught: the station has power' },
  'flag:n5.climbed': { kind: 'boolean', note: 'climbed the mast to the feeder: cut since 1986' },
  'flag:n5.studio': { kind: 'boolean', note: 'came down to the studio: the mic is live' },
  'flag:n5.broadcast-done': { kind: 'boolean', note: "Night 5's broadcast is over" },
  'flag:n5.name-heard': { kind: 'boolean', note: 'heard "Vikram Negi" on Night 5' },
  'flag:n5.riddle-open': {
    kind: 'boolean',
    note: 'Riddle 5 is asked and its words are on the dial',
  },
  'flag:n5.riddle-done': { kind: 'boolean', note: 'the final riddle met (answered or silent)' },
  'flag:n5.final-answer': {
    kind: 'string',
    note: "the final riddle: 'meri', 'uski', 'silence' or 'haan' (the Nishi answered)",
  },

  // Test content (P15.3's sample sequence).
  'flag:test.sequence-done': { kind: 'boolean', note: 'the sample sequence ran to its end' },
  'flag:test.beacon': { kind: 'boolean', note: 'the triangulation test beacon is on the air' },

  // Across the story.
  'flag:story.begun': {
    kind: 'boolean',
    note: 'a story game (a new game without a debug start): the story bars and gates apply',
  },
  'flag:story.tales-burned': { kind: 'number', note: 'tales the Vetala burned for wrong answers' },
  'flag:ending.reached': { kind: 'string', note: "the ending: 'a', 'b', 'c' or 'secret'" },
  // P17.5: the preludes' own ends (A: the transmitter broken mid-word; B: the new names read).
  'flag:ending.a-sabotaged': {
    kind: 'boolean',
    note: 'pulled the transmitter’s switch as it read',
  },
  'flag:ending.b-read': { kind: 'boolean', note: 'read the new names into her microphone' },
  'flag:story.real-midnight': {
    kind: 'boolean',
    note: 'a broadcast heard at real midnight (00:00–00:30 on the browser clock, GDD §5)',
  },
} as const satisfies Record<string, FlagDef>;

export type FlagKey = keyof typeof FLAG_DEFS;

export function isFlagKey(key: string): key is FlagKey {
  return Object.hasOwn(FLAG_DEFS, key);
}
