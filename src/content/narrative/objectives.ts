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
  ...perNight(2),
  ...perNight(3),
  ...perNight(4),
  {
    id: 'objective:n5.midnight',
    chapter: 'n5',
    activeWhen: { chapter: 'n5' },
    completeWhen: { flag: 'flag:n5.broadcast-done' },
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
