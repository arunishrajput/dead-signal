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
  { id: 'note:any.ears', chapter: 'n1' },
  { id: 'note:any.second-call', chapter: 'prologue' },
]);
