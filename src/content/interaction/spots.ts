import type { SpotInteraction } from '../schemas/interaction.schema';
import { SpotInteractionsSchema } from '../schemas/interaction.schema';

/**
 * The POIs' interactable spots by kind (P11.1). Using one announces `interactable:used`; what
 * follows is the story's (P15–P17: the PCO phone's calls, the radio shop's set) or a protection's
 * (P14: a temple bell stuns, GDD §7.6).
 */
export const SPOT_INTERACTIONS: Readonly<Record<string, SpotInteraction>> =
  SpotInteractionsSchema.parse({
    bell: { kind: 'use', verb: 'ring' },
    phone: { kind: 'use', verb: 'lift' },
    radio: { kind: 'tune', verb: 'tune' },
    'fuse-box': { kind: 'use', verb: 'use' },
  });
