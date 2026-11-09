/**
 * Focus movement for the settings menu (P12.6): the DOM half of `menu-nav.ts`. Controls sit in
 * rows (`data-nav-row` on the row's element); Up/Down move between rows, Left/Right within one,
 * and on a slider or a select Left/Right change the value instead, as game menus do.
 */

const FOCUSABLE = 'button, input, select, [tabindex]:not([tabindex="-1"])';

/** The enabled, rendered controls under `root`, in DOM order, outside any tab list. */
export function focusables(root: ParentNode): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const el of root.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (el.matches(':disabled') || el.closest('[role="tablist"]')) continue;
    if (el.getClientRects().length === 0) continue;
    out.push(el);
  }
  return out;
}

const rowOf = (el: HTMLElement): Element => el.closest('[data-nav-row]') ?? el;

/** The controls grouped by row, in order. */
function rows(items: readonly HTMLElement[]): HTMLElement[][] {
  const out: HTMLElement[][] = [];
  let last: Element | null = null;
  for (const el of items) {
    const row = rowOf(el);
    const current = out[out.length - 1];
    if (row === last && current) current.push(el);
    else out.push([el]);
    last = row;
  }
  return out;
}

const centerX = (el: HTMLElement): number => {
  const r = el.getBoundingClientRect();
  return r.left + r.width / 2;
};

/**
 * The control a row up (`step` −1) or down (+1) from `current`, the one nearest it across;
 * the first (or last) control when focus is elsewhere; null at either end.
 */
export function verticalTarget(
  root: ParentNode,
  current: Element | null,
  step: -1 | 1,
): HTMLElement | null {
  const grouped = rows(focusables(root));
  const at = grouped.findIndex((row) => row.some((el) => el === current));
  if (at < 0) {
    const edge = step > 0 ? grouped[0] : grouped[grouped.length - 1];
    return edge?.[0] ?? null;
  }
  const target = grouped[at + step];
  if (!target || !(current instanceof HTMLElement)) return null;
  const x = centerX(current);
  let best: HTMLElement | null = null;
  let bestDx = Number.POSITIVE_INFINITY;
  for (const el of target) {
    const dx = Math.abs(centerX(el) - x);
    if (dx < bestDx) {
      best = el;
      bestDx = dx;
    }
  }
  return best;
}

/** The control beside `current` in its row (null: none that way). */
export function horizontalTarget(
  root: ParentNode,
  current: Element | null,
  step: -1 | 1,
): HTMLElement | null {
  const row = rows(focusables(root)).find((r) => r.some((el) => el === current));
  if (!row) return null;
  return row[row.findIndex((el) => el === current) + step] ?? null;
}

/** Whether Left/Right change this control's value (a slider or a select) rather than move. */
export function isAdjustable(el: Element | null): el is HTMLInputElement | HTMLSelectElement {
  return (el instanceof HTMLInputElement && el.type === 'range') || el instanceof HTMLSelectElement;
}

// React tracks a controlled input's value through its own property; setting it through the
// prototype's setter and dispatching the native event is what makes React's onChange see it.
const setNativeValue = (el: HTMLInputElement | HTMLSelectElement, value: string): void => {
  const proto =
    el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
};

/**
 * Steps a slider or a select by `step` (a slider moves by its `data-pad-step`, else its `step`;
 * a select to the next enabled option). Returns whether the value changed.
 */
export function adjust(el: HTMLInputElement | HTMLSelectElement, step: -1 | 1): boolean {
  if (el instanceof HTMLSelectElement) {
    const options = [...el.options];
    let i = el.selectedIndex + step;
    while (options[i]?.disabled) i += step;
    const option = options[i];
    if (!option) return false;
    setNativeValue(el, option.value);
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  const min = Number(el.min || 0);
  const max = Number(el.max || 100);
  const by = Number(el.dataset.padStep ?? el.step) || 1;
  const next = Math.min(max, Math.max(min, Number(el.value) + by * step));
  if (next === Number(el.value)) return false;
  setNativeValue(el, String(next));
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/** "Activates" a control from a pad's A: clicks a button or checkbox, steps a select round. */
export function activate(el: Element | null): void {
  if (el instanceof HTMLSelectElement) {
    if (!adjust(el, 1)) {
      setNativeValue(el, el.options[0]?.value ?? el.value);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return;
  }
  if (el instanceof HTMLElement && !(el instanceof HTMLInputElement && el.type === 'range')) {
    el.click();
  }
}
