import type { InteractKind, VerbId } from '@content/schemas/interaction.schema';
import type { InputDevice } from '@engine/input';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/** The focused interactable as the prompt shows it (GDD §11). */
export type Prompt = {
  /** Its EntityId. */
  readonly id: string;
  readonly kind: InteractKind;
  readonly verb: VerbId;
  /** Seconds `interact` must be held (a ring); 0 is a press. */
  readonly holdS: number;
  /**
   * While a hold runs: when it began (`performance.now()`), so the ring fills by itself (CSS)
   * rather than by publishes. Null otherwise.
   */
  readonly holdStartedMs: number | null;
};

/**
 * What the interaction prompt needs (ARCHITECTURE §7, §14): the focus and the device whose glyph
 * to draw. Written by the `interaction.focus` system only when the prompt changes (a new focus, a
 * verb, a hold starting or stopping), never per frame.
 */
export type InteractionView = {
  readonly prompt: Prompt | null;
  readonly device: InputDevice;
};

export type InteractionStore = StoreApi<InteractionView>;

export const INITIAL_INTERACTION: InteractionView = { prompt: null, device: 'keyboard' };

/** Created once by the app (the prompt lives outside the game's React tree) and passed down. */
export function createInteractionStore(): InteractionStore {
  return createStore<InteractionView>()(() => INITIAL_INTERACTION);
}

/** True when two prompts show the same thing (no publish, no re-render). */
export function samePrompt(a: Prompt | null, b: Prompt | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.kind === b.kind &&
    a.verb === b.verb &&
    a.holdS === b.holdS &&
    a.holdStartedMs === b.holdStartedMs
  );
}
