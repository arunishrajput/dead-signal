import type { InputCode } from './codes';

/** Every action's input codes. An empty list leaves the action unbound. */
export type Bindings<A extends string> = { readonly [K in A]: readonly InputCode[] };

/** The player's changes over the defaults; a missing (or undefined) action keeps its default. */
export type BindingOverrides<A extends string> = {
  readonly [K in A]?: readonly InputCode[] | undefined;
};

/**
 * The effective bindings: each override replaces that action's whole default list. Only the
 * overrides are saved, so improving a default later reaches every player who didn't rebind it.
 */
export function resolveBindings<A extends string>(
  actions: readonly A[],
  defaults: Bindings<A>,
  overrides: BindingOverrides<A>,
): Bindings<A> {
  const out: { [K in A]: readonly InputCode[] } = { ...defaults };
  for (const action of actions) {
    const override = overrides[action];
    if (override) out[action] = override;
  }
  return out;
}
