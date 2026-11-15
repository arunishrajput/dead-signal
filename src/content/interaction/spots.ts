import type { SpotInteraction } from '../schemas/interaction.schema';
import { SpotInteractionsSchema } from '../schemas/interaction.schema';

/**
 * The POIs' interactable spots by kind (P11.1). Using one announces `interactable:used`; what
 * follows is the story's (P15–P17: the PCO phone's calls, the radio shop's set) or a protection's
 * (P14: a temple bell stuns, GDD §7.6) or the save's (P12.4: a Deep Sthaan's diya).
 */
export const SPOT_INTERACTIONS: Readonly<Record<string, SpotInteraction>> =
  SpotInteractionsSchema.parse({
    bell: { kind: 'use', verb: 'ring' },
    phone: { kind: 'use', verb: 'lift' },
    radio: { kind: 'tune', verb: 'tune' },
    'fuse-box': { kind: 'use', verb: 'use' },
    // A Deep Sthaan's diya (P12.4, GDD §7.11): hold to light it, then save.
    'deep-sthaan': { kind: 'use', verb: 'light', holdS: 1.2 },
    // P16: a cassette deck (the tale tapes), a bed for the night, and the new POIs' spots
    // (the story answers each through triggers on `interactable:used`).
    'tape-player': { kind: 'use', verb: 'play' },
    rest: { kind: 'use', verb: 'rest', holdS: 1 },
    projector: { kind: 'use', verb: 'use' },
    jack: { kind: 'use', verb: 'plug' },
    headset: { kind: 'use', verb: 'putOn' },
    sacks: { kind: 'use', verb: 'search' },
    files: { kind: 'use', verb: 'search' },
    slab: { kind: 'examine', verb: 'examine' },
  });
