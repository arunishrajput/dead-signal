/**
 * The jhola's UI strings (P11.4), spread into `en.jhola`. Its own file so the jhola's work and
 * the documents reader's don't edit one table at once. `{name}`-style holes are filled by the
 * jhola (`ui/jhola/jhola-model.ts` `fill`).
 */
export const enJhola = {
  title: 'Jhola',
  /** The overlay's label for screen readers. */
  label: 'Jhola: what you carry',
  /** The three places things are kept (GDD §7.10, §11: the torch and radio "in hand"). */
  sections: {
    hand: 'In hand',
    handHi: 'हाथ में',
    bag: 'Jhola',
    bagHi: 'झोला',
    pouch: 'Pouch',
    pouchHi: 'बटुआ',
  },
  /** The list of everything carried, for screen readers. */
  listLabel: 'Things you carry',
  /** A slot's label: its item, count and charges, or empty. */
  slot: {
    empty: 'Empty',
    /** "Torch cell, 2". */
    count: '{name}, {count}',
    /** "Matchbox, 7 matches left" (the noun per item: `charges`). */
    charges: '{name}, {charges}',
    inHand: '{name}, in hand',
    inPouch: '{name}, in the pouch',
    pouchEmpty: 'Nothing in the pouch yet',
  },
  /** What's left in a charged item, by item slug (`default` for the rest). */
  charges: {
    default: '{n} uses left',
    matches: '{n} matches left',
    oil: 'enough for {n} lamps',
    salt: 'enough for {n} lines',
  },
  /** The detail panel's line under the description. */
  detail: {
    count: '{count} in the jhola',
    inHand: 'In hand',
    inPouch: 'In the pouch',
    empty: 'An empty pocket of the jhola.',
    nothing: 'Pick something from the jhola.',
  },
  actions: {
    use: 'Use',
    combine: 'Combine',
    examine: 'Examine',
    letters: 'Letters',
    /** With the number of letters filed. */
    lettersCount: 'Letters ({count})',
    close: 'Close',
    cancel: 'Cancel',
  },
  /** The keys and pad buttons shown on the actions (names, not glyphs: screen readers too). */
  keys: {
    use: 'Enter',
    combine: 'C',
    examine: 'E',
    letters: 'L',
    close: 'Tab',
    cancel: 'Esc',
    padUse: 'A',
    padExamine: 'X',
    padBack: 'B',
  },
  /** Help along the cloth's edge. */
  hint: 'Arrow keys to choose · Enter to use · C to combine · E to examine · L for letters · Tab to close',
  hintPad: 'D-pad to choose · A to use · X to examine · B to go back',
  /** While choosing the second item of a combine. */
  combining: 'Combine the {name} with…',
  combiningHint: 'Choose a second item, or Esc to cancel.',
  combineCancelled: 'You put the {name} back.',
  combineSelf: 'Choose something else to combine it with.',
  /** What came of using or combining (a polite live region reads it). */
  used: {
    loadCellTorch: 'A fresh cell in the torch.',
    loadCellRadio: 'A fresh cell in the radio.',
    fillDiya: 'You fill a diya with oil.',
    equipTorch: 'You take the torch in hand.',
    equipRadio: 'You lift the radio.',
    lightMatch: 'You strike a match.',
    placeDiya: 'You set the diya down.',
    driveNail: 'You take out the nail.',
    pourSalt: 'You take out the salt.',
  },
  combined: {
    makes: 'You made: {name}.',
    loadsTorch: 'A fresh cell in the torch.',
    loadsRadio: 'A fresh cell in the radio.',
  },
  /** Why it didn't work. */
  failed: {
    missing: 'You don’t have that any more.',
    'no-use': 'There’s nothing to do with the {name} on its own.',
    'no-target': 'There’s nothing to use the {name} on.',
    'no-recipe': 'The {name} and the {other} don’t go together.',
    'no-room': 'There’s no room in the jhola for what that would make.',
  },
} as const;
