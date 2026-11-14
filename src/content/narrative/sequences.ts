import type { SequenceDef } from '../schemas/narrative.schema';
import { SequencesSchema } from '../schemas/narrative.schema';

/**
 * The story's scripted sequences (P15.3): timelines run by triggers, chapters and the broadcast.
 * The skeleton's sample walks every kind of step but the creatures; P15.5 adds the broadcast's,
 * P16–P17 the nights'.
 */
/** An ending's skeleton (P15.9): its lines through the radio at dawn, then the screen to black. */
const ending = (id: string, lines: readonly string[], gapS: number) => ({
  id: `sequence:ending.${id}`,
  lengthS: 2 + lines.length * gapS + 3,
  steps: [
    { at: 0, do: 'director', lock: true },
    { at: 0, do: 'slow', scale: 0.35 },
    ...lines.map((line, i) => ({ at: 1 + i * gapS, do: 'voice', line, radio: true })),
    { at: 1 + lines.length * gapS, do: 'fade', to: 1, s: 2.5 },
  ],
});

export const SEQUENCES: readonly SequenceDef[] = SequencesSchema.parse([
  // The endings (P15.9, GDD §5): P17 gives each its full sequence.
  ending('a', ['line:ending-a-1', 'line:ending-a-2', 'line:ending-a-3'], 6),
  ending('b', ['line:ending-b-1', 'line:ending-b-2', 'line:ending-b-3'], 6),
  ending('c', ['line:ending-c-1', 'line:ending-c-2', 'line:ending-c-3', 'line:ending-c-4'], 6),
  ending('secret', ['line:ending-secret-1', 'line:ending-secret-2'], 4),
  {
    id: 'sequence:test.sample',
    lengthS: 5,
    steps: [
      { at: 0, do: 'director', lock: true },
      { at: 0, do: 'slow', scale: 0.5 },
      // A glance down the road north of the dhaba, eased there, never taken from his eyes.
      { at: 0.2, do: 'look', target: { poi: 'poi:dhaba', at: [0, 1.6, -25] }, s: 1.5 },
      { at: 0.5, do: 'voice', line: 'line:test-hurry-up', radio: true },
      { at: 1, do: 'weather', state: 'drizzle', blendS: 4 },
      { at: 2, do: 'fade', to: 0.85, s: 1 },
      { at: 3.2, do: 'time', hhmm: '21:00' },
      { at: 3.3, do: 'note', note: 'note:any.second-call' },
      { at: 3.4, do: 'fade', to: 0, s: 1 },
      { at: 4.6, do: 'setFlag', flag: 'flag:test.sequence-done' },
      { at: 4.6, do: 'slow', scale: 1 },
      { at: 4.6, do: 'director', lock: false },
    ],
  },
]);
