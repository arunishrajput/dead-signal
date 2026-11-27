import type { NoteDef } from '../schemas/narrative.schema';
import { NoteDefSchema } from '../schemas/narrative.schema';

/**
 * Notes Vikram jots in his diary (P15.1): a line each, added by the story (a trigger's `note`
 * action, P15.2). Texts: `en.journal.notes`. P16–P17 add the nights' own.
 */
export const NOTES: readonly NoteDef[] = NoteDefSchema.array().parse([
  { id: 'note:prologue.barricade', chapter: 'prologue' },
  { id: 'note:prologue.broadcast', chapter: 'prologue' },
  { id: 'note:n1.gate-chained', chapter: 'n1' },
  { id: 'note:n1.mast-lights', chapter: 'n1' },
  { id: 'note:n1.fuse-blown', chapter: 'n1' },
  { id: 'note:n1.power-back', chapter: 'n1' },
  { id: 'note:n2.letters', chapter: 'n2' },
  { id: 'note:n2.switchboard', chapter: 'n2' },
  { id: 'note:n2.bhola-gone', chapter: 'n2' },
  // Night 3 (P17.1).
  { id: 'note:n3.dusk', chapter: 'n3' },
  { id: 'note:n3.dinesh', chapter: 'n3' },
  { id: 'note:n3.plaque', chapter: 'n3' },
  { id: 'note:n3.prayer-open', chapter: 'n3' },
  { id: 'note:n3.ledger', chapter: 'n3' },
  { id: 'note:n3.reels', chapter: 'n3' },
  { id: 'note:n3.valves', chapter: 'n3' },
  { id: 'note:n3.too-deep', chapter: 'n3' },
  { id: 'note:n3.third-call', chapter: 'n3' },
  { id: 'note:n3.payal', chapter: 'n3' },
  { id: 'note:n3.pacified', chapter: 'n3' },
  { id: 'note:n3.dinesh-gone', chapter: 'n3' },
  // Night 4 (P17.2–P17.3).
  { id: 'note:n4.dusk', chapter: 'n4' },
  { id: 'note:n4.bridge', chapter: 'n4' },
  { id: 'note:n4.mashaal', chapter: 'n4' },
  { id: 'note:n4.mashaal-burnt', chapter: 'n4' },
  { id: 'note:n4.pack', chapter: 'n4' },
  { id: 'note:n4.vetala', chapter: 'n4' },
  { id: 'note:n4.memory', chapter: 'n4' },
  { id: 'note:n4.gap', chapter: 'n4' },
  // Night 5 (P17.4).
  { id: 'note:n5.dusk', chapter: 'n5' },
  { id: 'note:n5.home', chapter: 'n5' },
  { id: 'note:n5.keys', chapter: 'n5' },
  { id: 'note:n5.no-fuel', chapter: 'n5' },
  { id: 'note:n5.no-crank', chapter: 'n5' },
  { id: 'note:n5.crank', chapter: 'n5' },
  { id: 'note:n5.power', chapter: 'n5' },
  { id: 'note:n5.feeder', chapter: 'n5' },
  { id: 'note:n5.studio', chapter: 'n5' },
  { id: 'note:any.ears', chapter: 'n1' },
  { id: 'note:any.second-call', chapter: 'prologue' },
]);
