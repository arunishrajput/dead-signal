/** A place's words on the map (see `PLACES`). */
export type MapPlaceWords = {
  readonly ink?: string;
  readonly pencil: string;
  readonly name: string;
};

/**
 * The places (POI ids, `content/world/layout.ts`): `ink` is Bhola's own label (only the places he
 * marked: his dhaba, the bazaar, the mandir, the bridge, the tower); `pencil` is what the player
 * writes on finding it (beside Bhola's ink where he wrote one); `name` is how the label for screen
 * readers says it.
 */
const PLACES: Readonly<Record<string, MapPlaceWords>> = {
  'poi:dhaba': { ink: 'ढाबा', pencil: 'Dhaba', name: "Bhola's dhaba" },
  'poi:bazaar': { ink: 'बाज़ार', pencil: 'Bazaar', name: 'the bazaar chowk' },
  'poi:post-exchange': { pencil: 'Post office', name: 'the post office and telephone exchange' },
  'poi:talkies': { pencil: 'Rajmahal Talkies', name: 'the Rajmahal Talkies' },
  'poi:bus-stand': { pencil: 'Bus stand', name: 'the bus stand' },
  'poi:phc-hostel': { pencil: 'PHC + hostel', name: 'the PHC and the school hostel' },
  'poi:mandir': { ink: 'भैरव मंदिर', pencil: 'Mandir', name: 'the Bhairav Mandir' },
  'poi:haveli': { pencil: 'Rawat haveli', name: 'the Rawat haveli' },
  'poi:baoli': { pencil: 'Baoli', name: 'the baoli' },
  'poi:iron-bridge': { ink: 'पुल', pencil: 'Iron bridge', name: 'the iron bridge' },
  'poi:kaal-ghat': { pencil: 'Kaal Ghat', name: 'Kaal Ghat' },
  'poi:relay-station': { ink: 'रेडियो टावर', pencil: 'Relay station', name: 'the relay station' },
  'poi:staff-quarters': { pencil: 'Staff quarters', name: 'the staff quarters' },
  'poi:terraces': { pencil: 'Terraces', name: 'the terraced fields' },
  'poi:landslide-scar': { pencil: 'Landslide', name: 'the landslide scar' },
  // The Deep Sthaan shrines (P12.4): the save points, pencilled as the player finds them.
  'poi:sthaan-highway': { pencil: 'Shrine', name: 'the shrine on the highway' },
  'poi:sthaan-ghat': { pencil: 'Shrine', name: 'the shrine on the ghat road' },
  'poi:sthaan-ridge': { pencil: 'Shrine', name: 'the shrine on the relay road' },
  'poi:sthaan-old-road': { pencil: 'Shrine', name: 'the shrine on the old road' },
  'poi:sthaan-midway': { pencil: 'Shrine', name: 'the shrine halfway down the highway' },
  'poi:sthaan-phc-lane': { pencil: 'Shrine', name: 'the shrine on the PHC lane' },
  'poi:sthaan-haveli-drive': { pencil: 'Shrine', name: 'the shrine on the haveli drive' },
  'poi:sthaan-relay-gate': { pencil: 'Shrine', name: 'the shrine below the relay gate' },
  // P16.1: where the drive ended.
  'poi:barricade': { pencil: 'Barricade', name: 'the landslide barricade' },
  'poi:shortcut': { pencil: 'Woodpile', name: 'the woodcutter’s clearing' },
};

/**
 * Bhola's map and the wristwatch's UI strings (P11.8), spread into `en.map`. Its own file so the
 * map's work doesn't edit the shared table.
 */
export const enMap = {
  title: 'Map',
  /**
   * The sheet's own words, in Bhola's hand (GDD §2.1: काला घाट; §14: Hindi as he'd write it).
   * The N on his arrow is how a hill-school map would mark it.
   */
  sheet: {
    heading: 'कालाघाट',
    river: 'स्याही गाड',
    north: 'N',
    /** Where the old highway goes on past his dhaba: the bypass tunnel (GDD §6.1). */
    tunnel: 'सुरंग',
    signature: '— भोला',
  },
  places: PLACES,
  /** The map's label for screen readers. */
  summary: "Bhola's hand-drawn map of Kalaghat. {found} of {total} places found. {where}",
  here: 'You are by {place}.',
  lost: "You can't tell where you are on it.",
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
