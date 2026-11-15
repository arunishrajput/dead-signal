import type { HintAction } from '@content/schemas/narrative.schema';
import { en } from '@content/strings/en';
import type { InputCode } from '@engine/input';
import { actionBindings } from '@game/input/game-input';
import type { PlayStores } from '@game/stores/play-stores';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import { Glyph, glyphCode } from './InteractionPrompt';
import styles from './KeyHint.module.css';

export type KeyHintProps = {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
};

/** One action's glyph for the device in use, and its word. */
function Hint({
  action,
  overrides,
  gamepad,
}: {
  readonly action: HintAction;
  readonly overrides: Parameters<typeof actionBindings>[0];
  readonly gamepad: boolean;
}): ReactElement | null {
  const code: InputCode | null = glyphCode(actionBindings(overrides, action), gamepad);
  if (!code) return null;
  return (
    <span className={styles.hint}>
      <Glyph code={code} />
      <span>{en.story.hints[action]}</span>
    </span>
  );
}

/**
 * The tutorial's key hints (P16.1, GDD §11 "no text walls"): when the story shows one (its `hint`
 * action), the actions' binding glyphs and a word each sit under the reticle for a few seconds,
 * then fade (a CSS animation keyed by the hint, so nothing publishes per frame). Hidden with the
 * prompts (the `prompts` setting). A polite live region.
 */
export function KeyHint({ play, settings }: KeyHintProps): ReactElement | null {
  const hint = useStore(play.story, (s) => s.hint);
  const device = useStore(play.interaction, (s) => s.device);
  const shown = useStore(settings, (s) => s.prompts);
  const overrides = useStore(settings, (s) => s.bindings);
  if (!shown || !hint) return null;
  return (
    <div
      key={hint.seq}
      className={styles.keyHint}
      role="status"
      aria-live="polite"
      data-testid="key-hint"
    >
      {hint.actions.map((a) => (
        <Hint key={a} action={a} overrides={overrides} gamepad={device === 'gamepad'} />
      ))}
    </div>
  );
}
