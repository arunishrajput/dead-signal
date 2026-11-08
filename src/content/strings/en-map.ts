/**
 * Bhola's map and the wristwatch's UI strings (P11.8), spread into `en.map`. Its own file so the
 * map's work doesn't edit the shared table.
 */
export const enMap = {
  title: 'Map',
  /** The wristwatch raised with T (GDD §11). `{time}` is 24-hour HH:MM. */
  watch: {
    label: 'Watch: {time}',
    /** At the 23:55 broadcast hold: the hands stand still. */
    labelHeld: 'Watch: {time}. The second hand has stopped.',
    /** Printed on the dial under the hands (no brand: GDD §14). */
    dial: '17 JEWELS',
    dialSub: 'SHOCK PROOF',
  },
} as const;
