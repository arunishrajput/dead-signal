import type { LampRule } from '../schemas/narrative.schema';
import { LampRulesSchema } from '../schemas/narrative.schema';

/**
 * POI lamps the story switches (P17): each on while its condition holds. Night 3: Dinesh's lantern
 * burns until the broadcast takes him (his room found with the radio still on and the lamp out).
 * Night 5's station lamps come on with the generator (P17.4).
 */
/** The relay station's lamps (brief P17-T3's ids), dead since 1986 until the generator runs. */
const STATION_LAMPS = [
  'hall-1',
  'hall-2',
  'generator-1',
  'control-1',
  'studio-1',
  'office-1',
  'corridor-1',
  'yard-1',
  'library-1',
] as const;

export const LAMP_RULES: readonly LampRule[] = LampRulesSchema.parse([
  { lamp: 'poi:haveli/light:dinesh-lamp', on: { not: { flag: 'flag:n3.dinesh-gone' } } },
  ...STATION_LAMPS.map((id) => ({
    lamp: `poi:relay-station/light:${id}`,
    on: { flag: 'flag:n5.power' },
  })),
  // ON AIR, over the studio's door: lit for the last broadcast.
  {
    lamp: 'poi:relay-station/light:on-air',
    on: { all: [{ flag: 'flag:n5.power' }, { flag: 'flag:n5.studio' }] },
  },
]);
