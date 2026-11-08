import type { WatchStore } from '@game/stores/map.store';
import type { ReactElement } from 'react';

export type WatchProps = { readonly watch: WatchStore };

/** The wristwatch raised with T (P11.8, GDD §11). Stub until P11.8's brief. */
export function Watch(_props: WatchProps): ReactElement | null {
  return null;
}
