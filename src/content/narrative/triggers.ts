import type { TriggerDef } from '../schemas/narrative.schema';
import { TriggersSchema } from '../schemas/narrative.schema';

/**
 * The story's triggers (P15.2): places, looks, hours, conditions and events that move the story.
 * The skeleton's few; P16–P17 add each night's. One of each kind, so every kind is exercised.
 */
export const TRIGGERS: readonly TriggerDef[] = TriggersSchema.parse([
  // The Prologue ends its walk at the dhaba (GDD §4 "Sanket").
  {
    id: 'trigger:prologue.arrive-dhaba',
    when: { kind: 'enter', area: { poi: 'poi:dhaba', radiusM: 30 } },
    conditions: { chapter: 'prologue' },
    actions: [{ do: 'setFlag', flag: 'flag:prologue.arrived' }],
  },
  // Night 1: the relay station's gate, chained (GDD §4 "Shor").
  {
    id: 'trigger:n1.relay-gate',
    when: { kind: 'enter', area: { poi: 'poi:relay-station', at: [0, -40], radiusM: 25 } },
    actions: [{ do: 'note', note: 'note:n1.gate-chained' }],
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
  // Arrived at the dhaba, he writes down how he got there (a condition trigger).
  {
    id: 'trigger:prologue.arrived-note',
    when: { kind: 'flag', condition: { flag: 'flag:prologue.arrived' } },
    actions: [{ do: 'note', note: 'note:prologue.barricade' }],
  },
]);
