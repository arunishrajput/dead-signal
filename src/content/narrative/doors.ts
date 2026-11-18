import type { DoorBar, DoorOpening } from '../schemas/narrative.schema';
import { DoorBarsSchema, DoorOpeningsSchema } from '../schemas/narrative.schema';

/**
 * Doors the story bars from the other side (P16.1): no key opens them while `while` holds; a try
 * rattles them and the prompt says Locked. Bhola sleeps behind his back room's door and won't open
 * it after dark (GDD §3: a voice-only ally) from the story's start until he's gone (Night 2's
 * midnight); debug starts (`?spawn=`, `?time=`) never begin the story, so the door keeps its key.
 */
export const DOOR_BARS: readonly DoorBar[] = DoorBarsSchema.parse([
  {
    door: 'poi:dhaba/door:back-room',
    while: { all: [{ flag: 'flag:story.begun' }, { not: { flag: 'flag:n2.bhola-gone' } }] },
  },
]);

/**
 * Locked doors with no key that the story opens (P17.1), for good once `when` holds: the haveli's
 * prayer room when its combination is set, Dinesh's room once the broadcast has read his name.
 */
export const DOOR_OPENINGS: readonly DoorOpening[] = DoorOpeningsSchema.parse([
  { door: 'poi:haveli/door:prayer', when: { flag: 'flag:n3.prayer-open' } },
  { door: 'poi:haveli/door:dinesh', when: { flag: 'flag:n3.dinesh-gone' } },
]);
