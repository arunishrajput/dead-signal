import type { ObjectiveDef } from '../schemas/narrative.schema';
import { ObjectivesSchema } from '../schemas/narrative.schema';

/**
 * The objectives graph (P15.1): the story skeleton's spine, one chain per chapter. P16–P17 add
 * each night's own goals (the fuse, the switchboard, the valves…) between these. Texts:
 * `en.journal.objectives`.
 */
const perNight = (n: 1 | 2 | 3 | 4): readonly unknown[] => [
  {
    id: `objective:n${n}.midnight`,
    chapter: `n${n}`,
    activeWhen: { chapter: `n${n}` },
    completeWhen: { flag: `flag:n${n}.broadcast-done` },
  },
  {
    id: `objective:n${n}.riddle`,
    chapter: `n${n}`,
    requires: [`objective:n${n}.midnight`],
    completeWhen: { flag: `flag:n${n}.riddle-done` },
  },
];

export const OBJECTIVES: readonly ObjectiveDef[] = ObjectivesSchema.parse([
  {
    id: 'objective:prologue.reach-dhaba',
    chapter: 'prologue',
    activeWhen: { chapter: 'prologue' },
    completeWhen: { flag: 'flag:prologue.arrived' },
  },
  {
    id: 'objective:prologue.answer-phone',
    chapter: 'prologue',
    requires: ['objective:prologue.reach-dhaba'],
    completeOn: { event: 'interactable:used', where: { tag: 'phone' } },
    sets: [{ flag: 'flag:prologue.phone-answered' }],
  },
  {
    id: 'objective:prologue.take-radio',
    chapter: 'prologue',
    requires: ['objective:prologue.answer-phone'],
    activeWhen: { flag: 'flag:prologue.call-done' },
    completeWhen: { flag: 'flag:prologue.radio-given' },
  },
  {
    id: 'objective:prologue.light-shrine',
    chapter: 'prologue',
    requires: ['objective:prologue.take-radio'],
    activeWhen: { flag: 'flag:prologue.radio-done' },
    completeWhen: { flag: 'flag:prologue.shrine-lit' },
  },
  {
    id: 'objective:prologue.rest',
    chapter: 'prologue',
    requires: ['objective:prologue.light-shrine'],
    activeWhen: { flag: 'flag:prologue.nishi-survived' },
    completeWhen: { flag: 'flag:prologue.done' },
  },
  // Night 1 (P16.3, GDD §4 "Shor"): the relay to shut down, its gate chained, the power traced
  // to the bazaar's transformer.
  {
    id: 'objective:n1.reach-relay',
    chapter: 'n1',
    activeWhen: { chapter: 'n1' },
    completeWhen: { flag: 'flag:n1.gate-seen' },
  },
  {
    id: 'objective:n1.fix-fuse',
    chapter: 'n1',
    requires: ['objective:n1.reach-relay'],
    completeWhen: { flag: 'flag:n1.fuse-fixed' },
  },
  ...perNight(1),
  // Night 2 (P16.6, GDD §4 "Chitthiyan"): the letters, the board's call to 1986; the PHC if he can.
  {
    id: 'objective:n2.letters',
    chapter: 'n2',
    activeWhen: { chapter: 'n2' },
    completeWhen: { flag: 'flag:n2.letters-found' },
  },
  {
    id: 'objective:n2.switchboard',
    chapter: 'n2',
    requires: ['objective:n2.letters'],
    completeWhen: { flag: 'flag:n2.call-1986' },
  },
  {
    id: 'objective:n2.phc',
    chapter: 'n2',
    optional: true,
    activeWhen: { chapter: 'n2' },
    completeWhen: { flag: 'flag:n2.file-read' },
  },
  ...perNight(2),
  // Night 3 (P17.1, GDD §4 "Kothi"): Dinesh, the locked room and its ledger, the baoli; the payal
  // if he carries it.
  {
    id: 'objective:n3.haveli',
    chapter: 'n3',
    activeWhen: { chapter: 'n3' },
    completeWhen: { flag: 'flag:n3.arrived' },
  },
  {
    id: 'objective:n3.prayer-room',
    chapter: 'n3',
    requires: ['objective:n3.haveli'],
    completeWhen: { flag: 'flag:n3.prayer-open' },
  },
  {
    id: 'objective:n3.ledger',
    chapter: 'n3',
    requires: ['objective:n3.prayer-room'],
    completeWhen: { flag: 'flag:n3.ledger-read' },
  },
  {
    id: 'objective:n3.baoli',
    chapter: 'n3',
    requires: ['objective:n3.haveli'],
    completeWhen: { flag: 'flag:n3.lullaby-heard' },
  },
  {
    id: 'objective:n3.payal',
    chapter: 'n3',
    optional: true,
    activeWhen: { all: [{ chapter: 'n3' }, { item: 'item:payal' }] },
    completeWhen: { flag: 'flag:n3.kamini-pacified' },
  },
  ...perNight(3),
  // Night 4 (P17.2–P17.3, GDD §4 "Kaal Ghat"): the ghat, the bargad and the memory; fire if he can.
  {
    id: 'objective:n4.ghat',
    chapter: 'n4',
    activeWhen: { chapter: 'n4' },
    completeWhen: { flag: 'flag:n4.arrived' },
  },
  {
    id: 'objective:n4.bargad',
    chapter: 'n4',
    requires: ['objective:n4.ghat'],
    completeWhen: { flag: 'flag:n4.memory-done' },
  },
  {
    id: 'objective:n4.mashaal',
    chapter: 'n4',
    optional: true,
    activeWhen: { all: [{ chapter: 'n4' }, { flag: 'flag:n4.arrived' }] },
    completeWhen: { flag: 'flag:n4.mashaal-lit' },
  },
  ...perNight(4),
  // Night 5 (P17.4, GDD §4 "Aadhi Raat"): home, the generator, the climb; the studio at midnight.
  {
    id: 'objective:n5.home',
    chapter: 'n5',
    activeWhen: { chapter: 'n5' },
    completeWhen: { flag: 'flag:n5.home' },
  },
  {
    id: 'objective:n5.power',
    chapter: 'n5',
    requires: ['objective:n5.home'],
    completeWhen: { flag: 'flag:n5.power' },
  },
  {
    id: 'objective:n5.climb',
    chapter: 'n5',
    requires: ['objective:n5.power'],
    completeWhen: { flag: 'flag:n5.climbed' },
  },
  {
    id: 'objective:n5.midnight',
    chapter: 'n5',
    activeWhen: { chapter: 'n5' },
    completeWhen: { flag: 'flag:n5.broadcast-done' },
  },
  // The endings' hands (P17.5): what the answer leaves him to do.
  {
    id: 'objective:n5.sabotage',
    chapter: 'n5',
    activeWhen: { flag: 'flag:n5.final-answer', is: 'meri' },
    completeWhen: { flag: 'flag:ending.a-sabotaged' },
  },
  {
    id: 'objective:n5.names',
    chapter: 'n5',
    activeWhen: { flag: 'flag:n5.final-answer', is: 'uski' },
    completeWhen: { flag: 'flag:ending.b-read' },
  },
  {
    id: 'objective:n5.answer',
    chapter: 'n5',
    requires: ['objective:n5.midnight'],
    completeWhen: { flag: 'flag:n5.riddle-done' },
  },
  // Optional across the story: every tale (GDD §5: the true ending needs all 25).
  {
    id: 'objective:story.tales',
    chapter: 'n1',
    optional: true,
    activeWhen: { tales: { min: 1 } },
    completeWhen: { tales: { min: 25 } },
  },
]);
