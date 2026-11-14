import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VOICE_SCRIPT } from '../../src/content/audio/script/index.ts';
import { VOICES } from '../../src/content/audio/voices.ts';
import type { ScriptLine } from '../../src/content/schemas/voice-script.schema.ts';
import { DOC_PATH, renderVoiceScriptDoc } from './vo-doc.ts';

const sample: ScriptLine = {
  id: 'line:test-pipe',
  speaker: 'bhola',
  chapter: 'n1',
  hi: 'हाँ | ना',
  roman: 'Haan | na',
  en: 'Yes | no',
  direction: 'Two\nlines',
  tags: '[softly]',
  radio: true,
  use: 'test',
};

describe('docs/VOICE_SCRIPT.md', () => {
  it('matches the data (run node scripts/audio/vo-doc.ts after changing the script)', () => {
    const committed = readFileSync(DOC_PATH, 'utf8');
    expect(committed === renderVoiceScriptDoc({ script: VOICE_SCRIPT, voices: VOICES })).toBe(true);
  });

  it('escapes table cells and shows tags, roman and the radio flag', () => {
    const doc = renderVoiceScriptDoc({ script: [sample], voices: VOICES });
    expect(doc).toContain(
      '| `line:test-pipe` | Bhola Kaka | हाँ \\| ना<br>*Haan \\| na* | Yes \\| no | `[softly]` Two lines | yes | test |',
    );
    expect(doc).toContain('## Night 1: Shor (Noise)');
    expect(doc).not.toContain('## Night 2');
  });

  it('lists every speaker in the casting table with its voice id', () => {
    const doc = renderVoiceScriptDoc({ script: VOICE_SCRIPT, voices: VOICES });
    for (const v of Object.values(VOICES)) expect(doc).toContain(`\`${v.voiceId}\``);
  });
});
