import type { ItemId } from '@content/schemas/item.schema';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/** The examine view as the UI shows it (P11.5): what's examined and the details found on it. */
export type ExamineState = {
  readonly item: ItemId | null;
  /** Detail ids of `item` found so far (now or before: their flags are set). */
  readonly found: readonly string[];
};

export type ExamineStore = StoreApi<ExamineState>;

export function createExamineStore(): ExamineStore {
  return createStore<ExamineState>()(() => ({ item: null, found: [] }));
}

/** What the UI turns and zooms the examined item with (P11.5), set while it's shown. */
export type ExamineControls = {
  turnBy(dYawRad: number, dPitchRad: number): void;
  zoomBy(factor: number): void;
  reset(): void;
};
