import { en } from '@content/strings/en';
import type { InputCode } from '@engine/input';
import { actionBindings } from '@game/input/game-input';
import type { InteractionStore } from '@game/stores/interaction.store';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useMemo } from 'react';
import { useStore } from 'zustand';
import styles from './InteractionPrompt.module.css';

export type InteractionPromptProps = {
  readonly interaction: InteractionStore;
  readonly settings: SettingsStore;
};

/** The binding to draw for the device in use: the first of an action's that belongs to it. */
export function glyphCode(codes: readonly InputCode[], gamepad: boolean): InputCode | null {
  return codes.find((c) => c.startsWith('pad:') === gamepad) ?? codes[0] ?? null;
}

const MOUSE_BUTTON = ['mouseLeft', 'mouseMiddle', 'mouseRight'] as const;

/** A key's cap text: `key:KeyE` → E, `key:Digit1` → 1, `key:Space` → Space. */
function keyCap(code: string): string {
  const name = code.slice('key:'.length);
  return name.replace(/^Key|^Digit/, '').replace(/(Left|Right)$/, '');
}

/** The glyph: a mouse with the bound button filled, a key cap, or a pad's round button. */
export function Glyph({ code }: { readonly code: InputCode }): ReactElement {
  if (code.startsWith('mouse:')) {
    const button = Number(code.slice('mouse:'.length));
    const label = en.prompt.glyphs[MOUSE_BUTTON[button] ?? 'mouseLeft'];
    return (
      <svg className={styles.mouse} viewBox="0 0 14 20" role="img" aria-label={label}>
        <rect x="1" y="1" width="12" height="18" rx="6" className={styles.outline} />
        <line x1="7" y1="1" x2="7" y2="8" className={styles.outline} />
        {button === 0 && <path d="M7 1.5 A5.5 5.5 0 0 0 1.5 7 V8 H7 Z" className={styles.fill} />}
        {button === 2 && <path d="M7 1.5 A5.5 5.5 0 0 1 12.5 7 V8 H7 Z" className={styles.fill} />}
        {button === 1 && <rect x="6" y="3" width="2" height="4" rx="1" className={styles.fill} />}
      </svg>
    );
  }
  if (code.startsWith('pad:')) {
    const name = code.slice('pad:'.length).toUpperCase();
    return (
      <span className={styles.pad} role="img" aria-label={`${en.prompt.glyphs.pad} ${name}`}>
        {name}
      </span>
    );
  }
  const cap = keyCap(code);
  return (
    <kbd className={styles.key} aria-label={`${en.prompt.glyphs.key} ${cap}`}>
      {cap}
    </kbd>
  );
}

/** The ring's circumference (r = 9 in a 24-unit box). */
const RING = 2 * Math.PI * 9;

/**
 * The interaction prompt (P11.1, GDD §11): while something has focus, a small dot at the reticle
 * with the verb and the binding's glyph beside it; a hold action draws a ring around the dot that
 * fills over its hold (a CSS animation from the hold's start, so nothing publishes per frame).
 * Hidden by the `prompts` setting. A polite live region for screen readers.
 *
 * Colour-blind-safe glyphs (P12.6, the `accessibility.colorBlindGlyphs` setting): every state
 * reads by shape and pattern, never by hue: a larger dot ringed in black, a hollow slashed dot
 * for something locked, a dashed track under a heavier solid fill for a hold, pure white on dark
 * backed key caps for more contrast.
 */
export function InteractionPrompt({
  interaction,
  settings,
}: InteractionPromptProps): ReactElement | null {
  const prompt = useStore(interaction, (s) => s.prompt);
  const device = useStore(interaction, (s) => s.device);
  const shown = useStore(settings, (s) => s.prompts);
  const safe = useStore(settings, (s) => s.accessibility.colorBlindGlyphs);
  const overrides = useStore(settings, (s) => s.bindings);
  const codes = useMemo(() => actionBindings(overrides, 'interact'), [overrides]);
  if (!shown || !prompt) return null;
  const code = glyphCode(codes, device === 'gamepad');
  const verb = en.prompt.verbs[prompt.verb];
  const locked = prompt.verb === 'locked';
  return (
    <div
      className={`${styles.prompt} ${safe ? styles.safe : ''}`}
      role="status"
      aria-live="polite"
      data-testid="prompt"
      data-glyphs={safe ? 'shapes' : 'default'}
    >
      <svg className={styles.reticle} viewBox="0 0 24 24" aria-hidden="true">
        {safe && locked ? (
          <g className={styles.lockedDot}>
            <circle cx="12" cy="12" r="2.6" />
            <line x1="10.2" y1="13.8" x2="13.8" y2="10.2" />
          </g>
        ) : (
          <circle cx="12" cy="12" r={safe ? 2.3 : 1.6} className={styles.dot} />
        )}
        {prompt.holdS > 0 && <circle cx="12" cy="12" r="9" className={styles.track} />}
        {prompt.holdStartedMs !== null && (
          <circle
            key={prompt.holdStartedMs}
            cx="12"
            cy="12"
            r="9"
            className={styles.ring}
            style={{
              strokeDasharray: RING,
              strokeDashoffset: RING,
              animationDuration: `${prompt.holdS}s`,
            }}
          />
        )}
      </svg>
      <span className={styles.label}>
        {code && <Glyph code={code} />}
        <span className={styles.verb} data-testid="prompt-verb">
          {verb}
        </span>
        {prompt.holdS > 0 && <span className={styles.hidden}>({en.prompt.hold})</span>}
      </span>
    </div>
  );
}
