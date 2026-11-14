/**
 * Loads the voice script and the casting table from `src/content` for the Node scripts. Content
 * modules use extensionless imports (the app's convention), which plain Node can't resolve, so they
 * load through Vite's module runner with the project's config, like `scripts/world/preview.ts`.
 */
import { resolve } from 'node:path';
import { runnerImport } from 'vite';
import type {
  ScriptLine,
  SpeakerId,
  VoiceCast,
} from '../../src/content/schemas/voice-script.schema.ts';
import viteConfig from '../../vite.config.ts';
import { REPO_ROOT } from '../assets/paths.ts';

export type VoiceData = {
  readonly script: readonly ScriptLine[];
  readonly voices: Readonly<Record<SpeakerId, VoiceCast>>;
};

async function load<T>(file: string): Promise<T> {
  const { module } = await runnerImport<T>(resolve(REPO_ROOT, file), {
    root: REPO_ROOT,
    configFile: false,
    resolve: viteConfig.resolve,
    logLevel: 'error',
  });
  return module;
}

export async function loadVoiceData(): Promise<VoiceData> {
  const { VOICE_SCRIPT } = await load<{ VOICE_SCRIPT: readonly ScriptLine[] }>(
    'src/content/audio/script/index.ts',
  );
  const { VOICES } = await load<{ VOICES: Readonly<Record<SpeakerId, VoiceCast>> }>(
    'src/content/audio/voices.ts',
  );
  return { script: VOICE_SCRIPT, voices: VOICES };
}
