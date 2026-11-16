# DEAD SIGNAL: Game Design Document

> **आधी रात का प्रसारण (Aadhi Raat ka Prasaran): The Midnight Broadcast**
> *"Do baar pukaare toh mat bolna. Teesri baar, maa hogi."*
> "If it calls you twice, don't answer. The third time, it will be your mother." (Sharda's lullaby)

Status: living document. Tuning numbers are starting values. Phases 13–17 refine them, and every number here is mirrored in `src/content/**` as data (this doc is the design intent; content files are the truth at runtime).

---

## 1. One-page summary
- **Genre:** first-person psychological survival horror, open world (bounded valley ~2×2 km), non-combat.
- **Platform:** desktop web browsers (WebGPU, WebGL2 fallback), keyboard + mouse (gamepad optional).
- **Length:** 90–120 minutes for the main path; 2.5–3 h for completionists (all 25 tales, true ending).
- **Logline:** Monsoon 1997. A young radio technician drives into Kalaghat, a hill town that vanished overnight in 1986, to shut down a relay tower that has had no power for eleven years and still broadcasts at midnight. Every night it reads a list of names, and everyone named disappears within a week. Last night it read *his* name. In his dead mother's voice.
- **The hook:** Folklore rules become mechanics. *Never answer the second call. Read the backward footprints. Salt, iron and fire hold the night back. When the radio speaks your name, cover your ears.*
- **Pillars**
  1. **Dread over gore.** Fear comes from anticipation, sound and rules you half understand. Gore is rare and meaningful.
  2. **The radio is your lifeline and your leash.** Tuning, direction-finding and static warnings help you. Switch it off and you're quieter, and blind.
  3. **A place that remembers.** Every room is a frozen moment of 1986. Story lives in letters, tapes, ghost broadcasts and the arrangement of things.
  4. **Folklore made real.** Indian folk horror (Nishi Daak, chudail, pishach, vetala) treated with respect, its rules turned into play.
  5. **Browser-native, no compromise.** It loads fast, runs at 60 FPS, and looks like an indie console game.
- **Tonal touchstones** (tone only, never copied): *Silent Hill 2* (grief and guilt made into a place), *Outlast* (helplessness, hiding), *Alan Wake* (light vs dark, the broadcast as a frame), *Kamla* (Indian domestic folk horror), *Tumbbad* (a family's generational pact with a hungry god), *Pontypool* (horror carried by a radio voice), *Baital Pachisi* (the Vetala's 25 tales).

## 2. Setting
### 2.1 Kalaghat (काला घाट), the place
A small hill town (fictional) in the forested Kumaon-style Himalayan foothills, on an old state highway: deodar and pine forest, oak and rhododendron slopes, terraced fields gone wild, slate-and-tin roofs, pastel lime-washed walls, a cold stream called **Syahi Gad** ("ink stream"). In 1989 a new tunnel bypassed the old highway, so nobody drives through any more. Landslides have closed the other roads.

### 2.2 Year: 1997
There are no mobile phones; there are STD/PCO booths, rotary phones, trunk calls, telegrams, transistor radios, cassette tapes and CRT TVs, all with **fictional** brands only. The isolation is believable without hand-waving.

### 2.3 Timeline (canon)
| Year | Event |
|---|---|
| ~1700s | A wandering tantrik binds a **Vetala** into the great *bargad* (banyan) at **Kaal Ghat**, the town's cremation ground: *"You will hang from this tree until someone gives himself to you freely."* |
| 1902 | Famine. **Thakur Hari Singh Rawat** of the haveli strikes a pact: each year, on the midnight of Shravan Amavasya (the monsoon new moon), the Rawats give the Vetala **one name**, spoken aloud and heard by its owner. In return, the hill stays prosperous and free of epidemic. The town crier was the first voice used, then the temple loudspeaker. |
| 1952 | The state broadcaster *Jan Vani* (fictional) builds the **Kalaghat Relay Station** on the north ridge, on land donated by the Rawats. The mast's copper ground radials are buried in the soil around Kaal Ghat. *The Vetala learns to speak through the tower.* |
| 1960s–85 | The yearly name is slipped into the late-night show *Aadhi Raat ki Chitthiyan* ("Midnight Letters"), where the announcer reads out the names of listeners who sent letters. The named die within a week: accidents, fevers. Townsfolk whisper of the "Shravan curse". |
| 1979 | **Kamini Rawat**, the haveli's young daughter-in-law, finds the pact ledger. That year's name is her newborn daughter's. The baby is "offered". Kamini drowns in the haveli **baoli** (stepwell), grieving and cursing the house, and becomes the **Chudail**. |
| 1981 | Lineman **Mohan Negi** falls from the mast; his name was the year's offering. He leaves a widow, **Sharda**, and a 4-year-old son, **Vikram**. |
| 1984 | Sharda becomes the voice of *Aadhi Raat*, a beloved, warm late-night storyteller. She sings her son a lullaby with a rule in it (the epigraph above). |
| Aug 1986 | **Cholera**, seeded from the poisoned baoli. Hundreds die in two weeks; pyres at Kaal Ghat burn without proper rites, and the hastily burned dead rise as **Pishach**. Landslides cut the roads. **Vikram (9) is dying.** Station manager **Dinesh Rawat** hands Sharda that year's name. She learns everything. |
| Shravan Amavasya, 1986 | Sharda goes to the bargad at midnight. The Vetala offers: *"His breath, for every name in Kalaghat, read in one night, in your voice."* She goes on air and reads the town's **birth-and-death register** in the *Chitthiyan* format: **1,913 names in 3 h 40 m**. Every person who hears their name fades where they sit, beside their radio: **1,907 people**. Six named people survive only because they weren't listening. She reads her own name last. **She skips exactly one name: Vikram Negi.** The town is empty by dawn. Vikram wakes cured and walks down to the highway holding the family transistor radio, still murmuring in his mother's voice. Found on the road, he remembers nothing. The official story: "landslide evacuation; residents relocated." |
| 1986–97 | Sharda's spirit, trapped inside the broadcast, holds the frequency **silent** for eleven years, reading the register on a loop that always skips one name. The Vetala's hunger grows. |
| Monsoon 1997 | Her hold weakens. On **1008 kHz** the dead tower starts broadcasting at midnight: the Vetala, wearing Sharda's voice, reads the names of the **six people who never heard their names in 1986**, and now they hear them. Each vanishes within a week. By the time the game starts, four are gone, including Gurnam Singh the trucker. **Bhola** is read on Night 1, and **Dinesh Rawat**, hiding at the haveli, on Night 3. **Day 0:** on a night shift at the Jan Vani monitoring station in Dehradun, Vikram hears the broadcast read **"Vikram Negi."** He has **seven nights**. He drives up the old highway alone. |

### 2.4 The Vetala's Rules (the canon logic that holds the plot and the mechanics together)
1. **To take, it must be heard.** It can only take a name its owner *hears* spoken. (Mechanic: cover your ears during the Midnight Broadcast. If you hear your full name read, you lose time and courage.)
2. **To be free, it must be answered.** It is freed only if someone *gives himself freely*, by answering its call. This is what the **Nishi** (its calling hands) want: answer "Haan?" or turn toward the voice, and you've given yourself.
3. **It can call only twice.** A demon's call comes twice; only a living throat, or love, calls a third time. (Mechanic: the Third Call.)
4. **It cannot lie, and it must ask.** It speaks only truths, though misleading ones, and must pose a riddle to whoever carries its questions. A right answer earns a truth; a wrong one costs something.
5. **Silence before the unanswerable sends it back to its tree.** When someone who *knows* a question has no answer stays silent, it must return to the bargad for that night (the Baital Pachisi rule).
6. **What it grants is lent.** A life it gives is called back when the lender calls the borrower home: *"Ghar aa jao, Vikram."*
7. **What it holds, it releases when it leaves the tree.** If it is ever freed, everyone it holds goes free too.

## 3. Characters
| Character | Role | Notes |
|---|---|---|
| **Vikram Negi** (20) | Player | Apprentice technician at the Jan Vani monitoring station. Quiet and practical, carries his father's tools. He speaks rarely: short muttered lines, never over gameplay. No memory before age 9. A recurring fever-dream image: a woman behind studio glass, finger to her lips. His name echoes *Vikram and Betaal*, which the game never states outright. |
| **Sharda Negi** | His mother; the voice | Warm, wry, devastated. Heard on radios, tapes and ghost broadcasts. The Vetala also uses her voice, so the player can never be sure which is which except by the Third Call. |
| **The Vetala** | The antagonist | Ancient, hungry, polite, pedantic about rules. Seen only in glimpses: an upside-down, bat-still shape among the banyan's aerial roots, too many joints, a radio-static face. Its true voice is many voices slightly out of sync. |
| **Kamini Rawat** (the Chudail) | Stalker and tragic figure | Her feet are turned backwards. Long wet hair, a red bridal *odhni* gone black. She hunts the night roads and forest looking for her daughter, and lures with a baby's crying. She can be **pacified** (optional quest, §8.6). |
| **Thakur Bhairav Singh Rawat** (dead) | Patriarch, pact-keeper | Known through the ledger, portraits and his private recordings. |
| **Dinesh Rawat** (alive, hiding) | Station manager, 1986 | Handed Sharda the name, fled the studio when she began reading, and has hidden in the haveli for eleven years, half mad. You hear him only through walls and on his office tapes. His name is read on Night 3; afterwards you find his chair empty and his radio still on. |
| **Bhola Kaka** (70) | The only living ally (voice) | Dhaba owner at the highway junction, Sharda's old friend, one of the six survivors (he was passed out drunk in the back room in 1986). He talks to Vikram by **PCO phone and CB radio**. His name is read on Night 1, and **he vanishes mid-call at midnight on Night 2**. |
| **Jaiswal-ji** | Monitoring-station chief (voice) | Calls in the Prologue and Night 1. Later calls come at impossible times: the Nishi mimicking him. |
| **The Listeners** | ≈1,900 shades | The vanished, frozen where they heard their names: sitting by radios, at tea stalls, in beds. They move only during the Midnight Broadcast, and only when unseen. |
| **Pishach** | Pack ghouls | The cholera dead, burned without rites. They haunt Kaal Ghat, the riverbank and the PHC morgue. |

## 4. Story structure
Prologue + **five nights** + epilogue. Each night: **Dusk** (arrival, safer exploration), **Night** (open-world objectives, creatures active), **23:55 hold** (the wristwatch stops at 11:55 PM until the player reaches the night's broadcast location: diegetic pacing), the **Midnight Broadcast** set piece (00:00), the **Vetala's riddle**, then **dawn** and a chapter card. Daytime is skipped narratively ("Vikram sleeps through the day at the dhaba / the staff quarters").

| Chapter | Title | Core beats | New mechanics | Threats |
|---|---|---|---|---|
| Prologue | **Sanket** (Signal) | Dusk drive ends at a landslide barricade; the jeep dies. An abandoned truck: engine running, cab radio playing the broadcast, door open (Gurnam Singh, survivor #1). **Bhola Dhaba**: the PCO phone rings (Jaiswal). Bhola tells the "Shravan curse" story and gives Vikram the old Negi transistor he kept. The first **Nishi call** (scripted and safe; Bhola shouts "Don't turn around!"). | walk/sprint/crouch, flashlight, radio basics, inventory, save shrine | Nishi (scripted) |
| Night 1 | **Shor** (Noise) | Walk the old road into the **bazaar**. Goal: reach the relay station and shut it down. The station gate is chained and the power is dead, yet the mast's red lights blink. Trace power to the bazaar transformer: a fuse puzzle. A forest-road shortcut leads to the **first Chudail encounter** (scripted chase that teaches hiding). Midnight Broadcast #1 at the bazaar chowk: the radios switch on, the Listeners stir, names are read, **"Bhola Prasad Joshi."** Riddle 1. | direction-finding, hiding, noise, backward footprints | Chudail (introduced), Listeners (broadcast only) |
| Night 2 | **Chitthiyan** (Letters) | The **Post Office & Telephone Exchange**: sacks of undelivered letters addressed to *Aadhi Raat*. The switchboard puzzle connects a call to 1986, and Vikram hears his mother cut off mid-sentence. The **PHC & school hostel**: the cholera ward, and a file reading *"Negi, Vikram, 9 yrs, critical, no saline,"* stamped **RECOVERED** in a different ink the next morning. Pishach in the morgue. A phones-ringing set piece across town. At midnight, **Bhola vanishes mid-call** (you hear his chair creak, then the dial tone). Riddle 2. | wounds, salt line, focus beam vs Pishach, phone calls | Chudail, Pishach (introduced), Nishi |
| Night 3 | **Kothi** (The Mansion) | **Rawat Haveli**: the courtyard, the zenana, the prayer room behind a combination lock (dates from the tales), the **pact ledger** with one name a year since 1902, and Kamini's diary. The **baoli** (descend as the water level drops via valves). Discover **the Third Call rule** in the patriarch's manuscript and in the lullaby fragments. Optional: the **payal quest**. Midnight Broadcast #3 reads **"Dinesh Rawat"**: you hear him scream somewhere in the haveli. Riddle 3. | iron nails at thresholds, diya placement, valve puzzle | Chudail (lair, peak hostility), Nishi |
| Night 4 | **Kaal Ghat** | Cross the old iron bridge to the cremation ghat and the **bargad**. The Vetala reveals itself (it cannot lie): *"Your mother gave me a town."* **Playable memory**: as **9-year-old Vikram**, fevered, walk through the living Kalaghat on Shravan Amavasya 1986 while every radio reads names and people fade one by one in front of you. You reach the station and see Sharda behind the glass. She sees you and puts a finger to her lips. Back in 1997, Riddle 4. The broadcast loop's **missing name** clicks into place. | fire (mashaal) vs pack, river traversal, memory sequence | Pishach pack (peak), the Vetala's presence |
| Night 5 | **Aadhi Raat** (Midnight) | The **Relay Station**: the staff quarters (Vikram's childhood home, his height marks on the doorframe), the diesel generator puzzle (fuel, crank, timing), the studio, then the **mast climb** in a storm. The last broadcast: the Vetala asks the **unanswerable riddle**, and the ending is chosen (§5). | climb, everything combined | All creatures; the Vetala's scripted pursuit on the mast |
| Epilogue | **Bhor** (Dawn) | Varies by ending. | | |

### 4.1 The five riddles (answers are given by tuning the radio dial to a *word* spoken by ghost voices at certain frequencies; see §7.3)
1. **Night 1:** *"I'm given to you before you can speak, and called at you after you can no longer answer. The living keep me; the dead spend me. What am I?"* **Answer: Naam (a name).**
2. **Night 2:** *"I cross the river without a boat and enter houses without a door. Once, the whole town opened its ears to me, and none of them closed again. What am I?"* **Answer: Awaaz (a voice / the broadcast).**
3. **Night 3:** *"A mother gives it once. The haveli took one every year. I lend it, but I can never own it. What is it?"* **Answer: Saans (breath / life).**
4. **Night 4:** *"It grows heavier the longer it's carried, though it weighs nothing, and lighter the moment it's spoken. Your mother carried one for eleven years. What is it?"* **Answer: Raaz (a secret).**
5. **Night 5 (unanswerable):** *"Your mother sold a town to buy your breath. If you give the breath back, the town was sold for nothing. If you keep it, you are the price of nineteen hundred lives. Tell me, son of Sharda: whose is the sin?"* The dial offers **"Meri" (mine)**, **"Uski" (hers)**, or the player can **stay silent**.

**Wrong answers** (Nights 1–4): the Vetala "takes something". The Director goes to *Peak* for 3 minutes and unleashes a hunt (Chudail or pack), and **one collected tale burns**: it can be found again later in a harder spot. The dawn chapter card shows a Listener standing somewhere new and closer. The game always continues, so there are real stakes but no dead ends. **Right answers** reveal a truth (a lore fragment and a voice line) and give a calm dawn.

- **As built (P16.3, Night 1):** Bhola comes on the CB at dusk. The relay's gate is chained where the service road reaches the ridge (the station's board, brick wings), under the mast whose red lights blink every night with no power: seen from the bazaar and the dhaba as a column of red points. Bhola says the power came from the bazaar transformer: its LT fuse box shows a carrier burnt through; a card of fuse wire lies on Bisht's bench; rewired, the transformer hums and the bazaar has power, but not the station. Down the forest shortcut between the service road's switchbacks, in a woodcutter's clearing, a baby cries in the trees, a woman asks after her daughter, and the Chudail comes down the slope behind him while Bhola shouts him behind the woodpile; she searches and goes (and Bhola warns of backward footprints). At 23:30 Bhola again; at midnight in the chowk the broadcast reads "Bhola Prasad Joshi" last; Bhola's reaction comes over the CB before the Vetala asks Riddle 1, and while the dial sits on a word the prompt says Speak with its hold ring.
- **As built (P16.1, the Prologue):** a new game starts at dusk (18:30, night 0) beside the station's dead jeep at a roadworks barricade on the old highway 130 m east of the junction (`मार्ग बंद · ROAD CLOSED`, the slip beyond it); the engine stumbles and dies, Vikram mutters, the view drifts back toward the dhaba. Gurnam's truck idles at the junction (its engine runs through Night 1), its cab radio playing *It's a long road, Gurnam-ji* to no one; his cassette in the deck is tale 1. At the dhaba the PCO phone rings until lifted (Jaiswal, cut off). Bhola speaks only through his back room's door, which he won't open after dark (no key opens it until he's gone, Night 2): the curse, and *that radio on the rack, beside mine, is your mother's*. With it in hand he gives the rules (tune to 1008, cover your ears, never turn when called twice) and asks him to light the shrine across the road (a new Deep Sthaan at the junction: the save is taught). 1008 kHz carries the dead station's ident that evening. Back at the verandah the first Nishi calls in his mother's voice (spared) while Bhola shouts through the door; then sleep on the hall's bench, and Night 1's card. Every verb is taught by a key hint under the reticle (walk/run, torch, diary, jhola, radio and tuning, ears), never a text panel.
- **As built (P15, the skeleton; ADR-0024):** the chapter follows the night (Prologue = night 0 … Night 5; the Epilogue once an ending is reached); each chapter sets the Director's profile and creature set (the Prologue quiet; Night 1 the Chudail only; Night 2 adds the Pishach and the Nishi; Night 4 the pack's), shows its card (रात १ · Night 1, *शोर*, Shor · Noise) and has a broadcast place: the bazaar's chowk, the post office & exchange, the haveli, Kaal Ghat, the relay station. The watch stops at 23:55 until the player stands there; at 00:00 the **Midnight Broadcast** takes every radio (the set to 1008 kHz), the lamps die, the Listeners wake, the rain rises and the town turns to the **Other Kalaghat** (a bruised red sky without stars, a rust murk, a cold weak moon, the town dark against it); the names are read with "Vikram Negi" among them: heard with ears open it spikes the heart and costs 20 minutes in a blackout. Then the **riddle**: the Vetala asks through the radio, ghost voices say words on their channels (the answer and three decoys), and the player tunes to one and holds *interact* 3 s to speak it. Right: the truth, then dawn and the next chapter's card. Wrong: the price, the last collected tale burns, a 3-minute hunt at Peak, then dawn. Night 5: Meri or Uski; the silence (45 s of goads and two Nishi calls in Sharda's voice) brings the Third Call to one with all 25 tales (turn to it: "Main hoon"), emptiness and death to one without (reload to the choice); answering a Nishi in the silence is Haan. Vikram's diary (J) keeps what to do, the tales and his notes. Placeholder voices until M15.1; P16–P17 write the nights.

## 5. Endings
| Ending | How | What happens |
|---|---|---|
| **A: Bujh Gaya** ("Extinguished") | Final riddle answered **"Meri"** (you take the guilt), then sabotage the transmitter during the broadcast. | The tower is the Vetala's throat. Destroyed while it speaks, it is unmade, and everyone it held is released: the Listeners crumble into ash that falls *upward*. But the lender's last act is to call back what it lent. At dawn Vikram sits down on the highway milestone, the radio in his lap hissing static, and does not get up. *Heroic, bittersweet.* |
| **B: Nayi Awaaz** ("New Voice") | Final riddle answered **"Uski"** (hers). The Vetala offers the microphone. Read the new names: the people you've learned of who are alive (Jaiswal-ji, Bhola's grandson, Gurnam's daughter…). | The debt is refinanced. Vikram lives. Epilogue: a night shift at a small-town relay station somewhere else. He leans into the mic, warm and wry like his mother: *"Aaj ki chitthiyan aayi hain…"* *Corruption ending.* |
| **C: Teesri Pukaar** ("The Third Call"), true ending | Requires all **25 tales**. At the final riddle, **stay silent** for 45 s while the Vetala goads you and the Nishi call twice in Sharda's voice (answer either and you die). By Rule 5 it must return to its tree. In the quiet, the voice calls a **third** time: *"Vikram… beta… Vikram."* **Answer it.** | Sharda, freed to speak, gives *herself* freely in her son's place ("Main hoon"). That frees the Vetala from the bargad, and by Rule 7 everything it held goes free. The last broadcast is Sharda reading all **1,914** names as a memorial, ending with his, spoken as a blessing, like a second *namkaran* (naming ceremony). His life is no longer lent. Dawn; the monsoon breaks. **Post-credits:** far away, a transistor radio on a tea stall clicks on at midnight in a voice that is many voices slightly out of sync. *It's free.* |
| **Secret: Haan** | Answer the Nishi at the climax ("Haan?", or turn to it). | The Vetala is freed through *you*. A short, horrible ending. The save is kept, so the player can reload. |
| **Real-midnight easter egg** | Play at real-world 00:00–00:30 (browser clock) during any Midnight Broadcast. | An extended broadcast plays extra tale fragments. The Vetala remarks on "the late hour where you are." |

Without all 25 tales, staying silent fails: *"You are silent because you are empty, not because you are wise."* The Vetala takes you, and you reload to the choice with a hint ("Some questions are answered by the stories you carry").

- **As built (P15.9, skeleton):** the final riddle's outcome sets the ending; Night 5's dawn takes the story into the Epilogue (its card), where the ending's sequence plays (its lines through the radio, then black); then the ending's card (its name, meaning and a few lines), the credits rolling from `credits.json`, and for the true ending the post-credits line alone on black. Reaching any ending records it and New Game+. A broadcast that starts at real midnight (00:00–00:30 on the browser clock) carries the Vetala's remark on "the late hour where you are." The epilogue's save is never written over the one before the final choice, so the secret ending (and emptiness) can reload to the choice. Ending A's sabotage, B's reading of new names and C's memorial are P17's.

## 6. World design
### 6.1 Map (≈2 × 2 km bowl valley; origin (0,0) = bazaar chowk; +Z = north; heights relative to the chowk)
```
 N ▲                         (+120 m ridge)
   │          ┌──────── Relay Station + 120 m mast (100, 760)
   │          │  Staff quarters (40, 690)
   │   ~ forest ~        ~ forest ~                     Syahi Gad ⇣ from NE
   │  Landslide scar                                        ╲
   │  (-600, 420)      Rawat Haveli on spur (620, 260) ──── baoli (660, 220)
   │                                                          ╲ river
   │ PHC + hostel (-420,150)   ■ BAZAAR (0,0)  Post+Exchange (70, 40)
   │                     Rajmahal Talkies (-60, 30) · bus stand (40,-60)
   │         Bhairav Mandir (-160, -260)                     iron bridge (380,-250)
   │   terraced fields (-320,-520)                   KAAL GHAT + bargad (460,-360)
   │                                                            ╲
   │  Old Highway switchbacks ↙                                   ╲ river exits S
   │ Bhola Dhaba + junction (-860,-720) ← bypass tunnel (off-map, SW)
   └───────────────────────────────────────────────────────────────► E
```
- **As built (P4, `content/world/layout.ts`, preview in `docs/images/world-preview.png`):** the coordinates above hold. The SW rim is a low pass, so the dhaba sits about 44 m above the chowk and the highway climbs down into the valley from there; the relay ridge is a broad 420 m shoulder that the service road climbs in zigzags (15% grade) to the station's pad at +120 m; two smaller ridges carry the terraces and the landslide scar. Only the chowk (0), the town lots beside it (post 1.5 m, talkies 1 m, bus stand −1 m) and the relay (+120 m) have fixed heights; every other POI's pad takes the natural ground there.
- **Vegetation (P5.2, `content/world/scatter.ts`):** Kumaon hill forest: banj oak in the damp valley bottom, chir pine on the dry middle slopes, deodar higher up and in a **sacred deodar grove** round the Bhairav Mandir; ferns on the forest floor, bushes at the edges, rocks thickest on slopes and the landslide scar, fallen logs, stumps and roots in the forest. The bazaar, the POI pads, the roads and the river banks stay clear.
- **Boundaries:** mountains rising +250–350 m around the bowl, landslides on the roads, the river gorge. Soft fog thickens near the edges, and the radio drowns in static ("the signal ends where the town ends").
- **Streets and roads:** the old highway (asphalt, potholes, milestones), the bazaar lanes (stone and mud), forest footpaths, the ridge service road to the station (gated), the haveli drive.
- **Safe-ish places:** Bhairav Mandir (temple bells, §7.6), the dhaba, and roadside **Deep Sthaan** shrines (save points).

### 6.2 POIs
| POI | Night(s) | Purpose | Highlights |
|---|---|---|---|
| Bhola Dhaba & junction | Prologue, all | Hub, tutorial, phone | Tin roof in the rain, a chai kettle still warm, the PCO booth, Bhola's CB set, the truck with its engine running |
| Bazaar & chowk | 1, broadcast hub | First town space | Shuttered shops, hand-painted Devanagari signs, a radio repair shop, a tea stall full of Listeners, a transformer |
| Rajmahal Talkies | 1–2 (optional) | Tales, a scare set piece | 1986 film posters (fictional), the projection room, the reel still on the projector |
| Post Office & Telephone Exchange | 2 | Letters, switchboard puzzle | Sacks of letters to *Aadhi Raat*, patch cords, phones ringing across town |
| PHC & school hostel | 2 | Cholera history, Pishach | Saline crates (empty), ward beds, the morgue, Vikram's file |
| Bhairav Mandir | all | Sanctuary, bells | Bells, oil lamps, a peepal tree, sindoor-red stone |
| Rawat Haveli & baoli | 3 | The pact, Kamini | Courtyard, zenana, portraits with scratched-out eyes, the prayer room, the ledger, the stepwell |
| Kaal Ghat & bargad | 4 | The Vetala | Pyres, ash, aerial roots like hanging bodies, the iron bridge, river mist |
| Relay Station & staff quarters & mast | 1 (gate), 5 | The climax | Generator room, transmitter hall, studio with *Aadhi Raat* on air, childhood home, the climb |
| Forest, terraces, landslide scar | all | Stalking ground | Deodar cathedral silence, fog pockets, backward footprints in mud |

**As built (P10.6): Bhola Dhaba** (`content/pois/dhaba.ts`), north of its roadside sign, west of Gurnam's truck, its front to the road. A mint lime-washed eating hall (8 × 6 m) under a rusted tin gable, open to the road through two wide openings onto a concrete verandah under a tin lean-to on wooden posts: three tables and six benches, the blue tea counter (pressure stove, kettle, a tray of glasses, an LPG cylinder behind), a rack with Bhola's transistor, sacks, a painted menu (`चाय 2/-  ·  दाल 8/-`…: prices as written in 1997, before the ₹ sign) and a 1997 calendar; a tube over the counter, two bulbs over the tables. Behind it, through a creaking door, the low back room where Bhola slept off 1986: charpai (hide under it), steel almirah, tin trunk with the hurricane lantern, a calendar still at August 1986. Against the hall's east wall the ochre STD/PCO booth: glazed on two sides (the door is plank: the kit has no glazed leaf), a rotary phone on a table, the yellow `STD · ISD · PCO` board. Outside: the `चाय` board, a hand-pump, a charpai, a bicycle and two torn 1986 posters from the Rajmahal Talkies (*Raat Ka Musafir*, *Do Phool*). The hall sounds like an open shed (`town`), the back room and the booth like rooms.

**As built (P10.6): the bazaar and the chowk** (`content/pois/bazaar.ts`). The chowk is the open square at the valley's origin (the `?spawn=bazaar` point), where the way in from the bus stand meets the relay service road; the main street runs north from it toward that road (the street is the road's way into town: no carriageway crosses the pad), paved with stone flags between two rows of shop-houses about 10 m apart, abandoned in a hurry in 1986: shutters down, upper windows shuttered, boards fading, calendars stopped at August 1986. At the street's mouth two shops face the chowk and stayed open: **Mohan's tea stall** (sky blue, tin lean-to; the counter with a pressure stove, kettle, glasses and a hurricane lantern behind a half-up shutter you duck under, a side door on the street, benches and a table inside, a charpai to hide under, a dead tube light, `चाय 1/-` on the menu, a tin awning on posts over benches outside: where the Listeners will sit, P14) and **Bisht Radio Service** (ochre, two storeys, slate; a half-up shutter and a creaking door, one bare bulb still burning over a workbench of opened sets and a soldering iron, two racks of valve and transistor sets under `आज नकद कल उधार`, a steel almirah to hide in, a Jan Vani tin advert and 1986 posters from the Rajmahal Talkies on its street wall). Up the street, shut: Pandey Cloth House (wooden balcony, slate), Pant Kirana Bhandar (whose calendars hang at the dhaba), Kumaon Medical Hall (RCC, a locked door), Tiwari Mishthan Bhandar (bal mithai; metal balcony), New Fashion Tailors, an alley, and Pahad Hardware Store (its upper storey never plastered: bare brick), with concrete otlas before the shutters, sacks, a bench and a bicycle. On the chowk's south side, what the player sees first: the **transformer** on its double-pole frame (Night 1's fuse puzzle; the LT fuse box with its `खतरा` plate at chest height faces the chowk, barbed wire round the poles), a hand-pump, a shut paan kiosk and the town board (`नगर पंचायत कालाघाट`). Both shops sound like rooms.

**As built (P10.6): the Bhairav Mandir** (`content/pois/mandir.ts`), in the clearing of the sacred deodar grove (the deodars stand from 33 m out), at the end of the mandir lane and facing east down it: the lane runs straight through the gate to the shrine's door. A low coursed-stone wall round the compound, a gate with a diya burning on each post (what the lane sees of it at night); inside, a flagstone platform (jagati) 0.6 m up with four steps on the lane's axis, diyas along its edge and a painted `जूते यहाँ उतारें` by the steps. On it the shrine: a square cella of grey coursed stone under a stepped pyramidal (phamsana) roof of slate-topped tiers with wooden eaves, crowned by a stone amalaka and a brass kalash; a carved wooden doorway (stepped bands, rosettes, a lotus medallion; no figures) under a marigold garland and the board `श्री भैरव मंदिर`, diyas at its foot and a red tin donation box (`दान पात्र`) beside it. Before the door, four brass bells hang from a wooden beam on two posts under a little slate gable, across the way in (P11 rings them, P14 gives them their stun; a fifth hangs in the cella). Inside, by a diya's light under a smoke-blackened ceiling: the sindoor-smeared stones on a stone pedestal (aniconic: rough stones, no face or likeness), garlanded, a garland on the wall above, the puja vessels before them (thali, lota, a kalash with mango leaves and a coconut, a hand bell, incense). NE of the platform a peepal on its stone chabutra, red and yellow kalava wound round its trunk, a diya at its foot. Calm and cared for: nothing broken, burnt or defaced. The cella sounds like bright stone (`stepwell`: its flutter matches the 3.6 m between its walls; bells ring long in it).

### 6.3 Time and weather
- Clock: free roam runs at **1 game hour = 2 real minutes** (a night 18:30→05:30 ≈ 22 min of clock time, plus holds). The clock **holds at 23:55** until the night's broadcast trigger. Interiors don't slow time.
- **As built (P6):** Kumaon, 1 August 1997: the sun sets ~19:05 by the watch (the valley's rim shades it earlier), the blue hour ends ~19:40, dawn light from ~05:00; the moon follows a phase per night (waxing to Night 3's gibbous, then the new moon of Night 4). Sodium streetlights at the dhaba junction and on the road into the bazaar come on one by one from 18:50 and go out at 05:20; some are dead, some failing, some buzz. Exposure is fixed per time band.
- The weather leans monsoon: drizzle, heavy rain, fog banks, thunderstorms (Night 5 is a storm). Clear moonlit nights are rare and precious: Night 3 has a gibbous moon, and Night 4 is the new moon, pitch black.
- **As built (P7.1):** six weather states (clear, overcast, drizzle, rain, storm, fog bank) on a schedule per night (`content/world/weather.ts`): the Prologue drizzles, rains, then fogs over; Night 1 clouds over into rain by 21:00; Night 2 starts in fog; Night 3 clears from 20:00 for the moon; Night 4 sinks into river mist; Night 5 rains from 19:30 and storms from 21:00. Changes take one to four minutes: clouds come first and the rain after them, the rain stops before they clear, and the ground stays wet for minutes after. The Director can hold any state.
- **As built (P7.2–P7.6):** height and distance fog (a ground layer that drowns the valley floor in a fog bank); light shafts from the torch and the streetlamps; rain that never falls indoors; surfaces that darken and shine as they get wet, with rain-rippled puddles in the potholes, the wheel ruts and the flat ground; lightning in rain and storms (Night 5's storm about four strikes a minute) that flickers through its strokes, throws hard shadows from the strike's side, lights the clouds over it, and thunders a few seconds later by distance. In photosensitivity mode a strike is one slow, dim swell.
- **As built (P7.7):** fireflies blink near the ground on clear nights (fewer under cloud, none in rain, none by day); dust hangs in the air of rooms and shows in the torch's beam; water drips from the eaves while the world is wet, faster in heavy rain; low mist sheets drift along the Syahi Gad, thick in a fog bank and thinner by day.
- **Other Kalaghat** (during broadcasts): sodium-orange glow on everything, rain falling *upward* in slow motion, every window lit as in 1986 with no one inside except Listeners, the sky a starless bruise. Achieved through post, fog, light and sky state swaps plus world-variant props (§ARCH).

## 7. Mechanics
### 7.1 Movement (starting values)
| Param | Value |
|---|---|
| Walk / sprint / crouch speed | 1.6 / 5.2 / 0.9 m/s (no separate jog; analog in between on a gamepad) |
| Acceleration / deceleration | 9 / 12 m/s² ground · air control 0.25 |
| Jump | 0.9 m apex, coyote 0.1 s, buffer 0.1 s (no parkour) |
| Stamina | 100 · sprint drains 14/s · regen 9/s after 1.2 s · **exhausted** below 10: no sprinting until 35, and loud breathing (6 m noise) |
| Capsule | r 0.3 m · standing 1.75 m (eyes 1.62) · crouch 1.15 m (eyes 1.05) · step 0.35 m · max slope 46° |
| Camera | FOV 75° (60–100) · head-bob scaled by speed (Reduce Motion disables it) · sprint FOV +4° · landing dip · lean Q/E ±12° (with collision check) |

### 7.2 Flashlight
- A 1997 steel torch with a warm 3000 K beam, cone 28°, range 22 m, and a cookie texture (lens scratches, reflector ring), with a dim spill around the beam as a real reflector throws.
- Battery: one cell lasts **6 min** of light. Below 15% the beam **flickers**. **Shake** (press F rapidly) restores 6 s of full beam, once per 30 s.
- **Focus beam** (hold RMB): cone 12°, range 32 m, 3× drain. It **freezes Pishach** in the beam (they pause for 3 s, then flinch away) and reveals hidden writing (UV-like "sindoor" marks).
- Light makes you visible: with the beam on, creatures can see you at up to 40 m, versus 12–18 m in darkness.

### 7.3 The Radio (core)
- **Device:** a two-band transistor (MW 530–1600 kHz, plus SW) with a dial, a signal needle and a telescopic antenna. It is held in the left hand in view, and the flashlight can be held at the same time (radio at the hip).
- **Tuning:** scroll or Q/E while held. Stations: static, music fragments from 1986, and **frequencies of interest** (1008 kHz is the Signal; ghost broadcasts on frequencies written in letters and graffiti).
- **Direction-finding:** raise the antenna (hold R). The needle and clarity rise as your heading and position line up with a source. Triangulate from two positions to find buried tins, radios in walls and tales.
- **Static as warning:** within 40 m of a creature the hiss swells, crackles and pops. That gives proximity, not direction.
- **Noise:** radio on = an 8 m noise radius. Off = silent, and no warnings.
- **Ghost broadcasts:** location- and time-gated audio from 1986, which is where most of the 25 tales live.
- **Riddle answers:** during a riddle, ghost voices speak *words* at certain frequencies. Tune to the answer and hold for 3 s to "speak" it.
- **Ear-cover:** hold **V** (rebindable; C is crouch, because Ctrl can't be used in a browser): it muffles all audio, prevents "hearing your name" (Rule 1) and slowly calms fear, but you're deaf to danger.
- **As built (P15.6–P15.7):** ghost broadcasts are stations on the air only in their hours and near where they were sent; heard through once, each gives its tale (Gurnam 945 kHz by the junction, the tailor 1287 kHz and the tea stall 711 kHz in the bazaar so far). The register loop is Sharda reading the names on 1413 kHz from the dead tower, found only with the antenna raised. A riddle's words are on their own channels while it's open; tune and hold *interact* 3 s to speak one.

### 7.4 Noise model (meters, before surface multipliers)
crouch 1.5 · walk 4 · sprint 16 · land from a jump 8 · exhausted breathing 6 · radio on 8 · door open 5 / slam 15 · knocking objects over 10 · bells 40.
Surface multipliers: puddle ×1.5, gravel ×1.3, wood ×1.2, glass/tin ×2, mud ×0.8, grass ×0.7, carpet ×0.5. Rain at full intensity masks noise ×0.7.

### 7.5 Hiding
Hide spots: steel *almirah* (wardrobe), under a *charpai* or bed, behind a water tank, a pyre-wood stack. Entering takes 0.6 s; you can peek (narrow view).
**Hold breath** (Space while hidden): up to 8 s, then a loud gasp (6 m) and 6 s of recovery. Creatures that saw you enter will search it. The **Chudail learns** (§8.1).
- **As built (P13.7, the part the Chudail needs; P14.7 brings peeking and held breath):** every prefab hide spot is something you can touch: hold *interact* 0.6 s to get in, press it to get out. Hidden, you stand pressed to it, unable to move, and creatures can't see you; one that saw you get in (within the last 0.6 s) will search it for sure.
- **As built (P14.7):** all four kinds are in the world (the dhaba has an almirah and a charpai in its back room, and a water tank and a woodpile behind it). Hidden, you see from the spot: through the almirah's door crack or from under the charpai, looking out, or crouched behind the tank or woodpile; the view turns only a little and the dark closes in. Q/E peeks (the view opens, but anything within 6 m looking your way sees you). Your breathing can be heard a metre and a half off (more with a racing heart): a Chudail that hears it searches that spot and finds you. Space holds your breath, silent, for up to 8 s; then you gasp (heard 6 m off) and can't hold it again for 6 s.

### 7.6 Folk protections (scarce consumables, not weapons)
| Item | Use | Effect |
|---|---|---|
| **Iron nail** (lohe ki keel) | Drive into a threshold or door frame (2 s) | The Chudail can't pass for 90 s. Brandishing one repels her once at <2 m (consumed). |
| **Salt** (namak pouch, 3 uses) | Pour a line (hold, up to 3 m) | Pishach can't cross it for 90 s. Rain halves the duration. |
| **Diya + oil + matches** | Place and light (2.5 s) | A 6 m warm safe radius for 60 s against Pishach and Listeners. Also a light source. Rain can put it out unless you're under cover. |
| **Mashaal** (torch, Night 4) | Carry and swing | Pishach flee at 4 m. Burns for 120 s. |
| **Temple bells** | Ring (Bhairav Mandir and small roadside bells) | Stuns creatures within 25 m for 4 s, once per bell per night. Loud (40 m), so it attracts others later. |

- **As built (P14.2b, bells):** the Bhairav Mandir's five bells ring with *interact*: heard 40 m off every time; the first ring of each bell each night holds every creature within 25 m where it stands for 4 s (a stunned Chudail can't catch you). Which bells have rung isn't saved. No bell sound yet (P14.3 sources recordings).

### 7.7 Harm and death
There's no health bar. The **Chudail** and **Nishi** kill on a catch (short first-person sequence). **Pishach** *wound* you on the first hit (limping, blurred edges, 60 s, slower stamina regen); a second hit while wounded kills. **Listeners** grab: a cold freeze, fear spikes to max, and you're shunted 30 m backwards into darkness. Death reloads the last shrine save or autosave. Repeated deaths make the Director lengthen relax phases (§9).
- **As built (P14.2b):** a Pishach's first blow wounds you for 60 s: you walk and run at 70 %, stamina comes back at half the rate, and the edges of the screen close in; a second blow while wounded kills. The wound isn't saved.
- **As built (P14.8):** each kill has a short first-person sequence before the death screen: the Chudail screams in your face and you're thrown back (1.7 s); the Pishach's second blow knocks you down onto your side (1.8 s); the Nishi snaps your head round to the voice and the static takes you (1.4 s). Then the screen fades to black, and Try again loads the last save.

### 7.8 Fear: *Dhadkan* (heartbeat)
- 60–180 BPM. It rises with darkness (no light within 5 m), creature proximity or sightings, scares, Nishi calls, being alone for long stretches, and hearing names. It falls in light, at shrines, while covering your ears, and with time.
- Effects scale from 100 BPM: audible heartbeat, vignette, desaturation, then chromatic fringing, slight camera sway, and the Director's hallucination chance (apparitions that aren't there).
- At 170+ comes **panic**: 1.2 s of loss of fine control (the camera jerks toward the last sound) and a chance to drop the torch beam (it flickers off).
- **As built (P14.1):** darkness (no torch beam and no lamp reaching you, at night) holds the heart near 78; a creature closing raises it steeply (≈ +30 at 10 m), seeing her +35 for a few seconds after, a chase +30; scares, a chase starting, the lure's cry, a slammed door and near lightning spike it and the spike fades over ~10 s; alone in the dark for 2–8 minutes adds up to 14. It rises in about 2 s and falls over 10–30 s: faster in lamp light, with the ears covered, fastest at a lit shrine or in a diya's circle. From 100 the heartbeat, vignette and grey; from 130 the fringe and a slight sway of the head; at 170 panic (once per 20 s at most): look goes coarse for 1.2 s, the head snaps most of the way toward the last sound, and one time in three the torch flickers out.

### 7.9 The Nishi call (the Third Call rule)
- The Director spawns a Nishi when you're alone, in darkness, fear ≥ 90, and it's been at least 4 min since the last one. It never fires inside the safe radius of a shrine or diya.
- **Call 1:** your name from behind or to the side (spatialized, 6–12 m) in a loved voice (Sharda, Bhola, Jaiswal; later your *own* voice). **Call 2** comes 3–5 s later, closer.
- **The rule:** for 6 s after each call, if your **camera turns within ±50°** of the source direction, **or you move toward it** (≥1.5 m of closing distance), the Nishi takes you. Keep walking, keep looking away, or cover your ears (hold V) to break the call.
- A real third call only happens in authored story moments (Prologue tutorial, Night 3 reveal, the finale).
- **As built (P14.5):** the Director sends a Nishi in Build or Peak when you're alone (no creature within 40 m, nothing chasing), in the dark, outside a safe circle, with the heart at 90+, at most every 4 minutes. Call 1 comes 6–12 m off from behind or the side (100–260° round from where you face), call 2 3–5 s later and 3–6 m off. Turning within ±50° of a call or closing on it by 1.5 m in its 6 s takes you: her silhouette for a single frame where the voice was, then death. Holding V (covering your ears) breaks it. The voices (Sharda, Bhola, Jaiswal) are placeholders with subtitles until P15. The story can ask for a sequence of three. Since P15.4 the Director sends a Nishi only in chapters that allow it (from Night 2, GDD §4); the story's calls (the final riddle's silence) can spare the player, so a take becomes the secret ending instead of a death.

### 7.10 Inventory
- A cloth **jhola** (shoulder bag) with **8 slots** for tools and consumables (stack sizes: cells 4, matches 1 box of 10, salt 3 uses, nails 3), plus a **pouch** for key and story items (unlimited), a **letters folder** (documents) and a **tale register** (collected tales).
- Combine: oil + diya → filled diya; cell + flashlight or radio → refill. Examine: rotate and zoom any item; some reveal hidden marks (the back of a photo, a date engraved inside a payal).
- **As built (P11):** the jhola holds 8 slots (stacks per item: cells 4, nails 3; a matchbox's 10 sticks, a salt pouch's 3 lines and a bottle of mustard oil's 3 fillings are charges on one slot); the torch and radio are in hand; keys and story items go in the pouch; documents in the letters folder. Tab or I opens it over a **paused** world (the examine view and the documents reader pause it too; Bhola's map, on M, is held in real time). Using a cell loads it into the torch (or the radio); oil fills a diya; a filled diya, an iron nail or salt starts **placing** (the prompt says what, a hold ring times it: diya 2.5 s with a match to light it, nail 2 s into a door's frame, salt grown while held up to 3 m). Examining turns and zooms an item in its own light over the dimmed world; turning the payal to look inside its band, close, finds the name scratched there (a story flag). Everything you can touch shows a dot, the binding's glyph and a verb near the reticle (Open, Close, Pick up, Lift, Ring, Tune, Unlock, Locked…), with a hold ring for holds and a faint warm lift on the thing itself that never lights it in the dark. Keys unlock their doors and containers for good; the dhaba's back room is locked, its key in the PCO booth.

### 7.11 Saving
Light the diya at a **Deep Sthaan** roadside shrine to save (diegetic). There are three manual slots plus an autosave at chapter transitions and after the broadcasts. The save captures the world state (§ARCH SaveSlice).
- **As built (P12.4):** three Deep Sthaan stand on the verges of the highway (between the dhaba and the bazaar), the ghat road (before the iron bridge) and the relay road's switchbacks: a limewashed stone niche a metre square under a slate gable, on a stone plinth, a sindoor-smeared stone and a clay diya inside. Holding *interact* on the diya lights it (the first time; it burns from then on, a warm pool on the verge that marks a found shrine at night) and opens the slot list over a paused world. The map pencils each shrine in when found. Autosave at dusk (a chapter until P15's) and after a broadcast.

## 8. Creatures
### 8.1 Chudail (Kamini): the Stalker
- **Zones and time:** forest roads, the bazaar edges, the haveli. Night 1 onward, 20:00–04:30. In some form she's always in the world at night (the Director moves her abstractly when far away).
- **Senses:** sight 75° cone, 30 m (40 m if your light is on; 6 m if you're crouched in darkness); **excellent hearing** (noise radius × 1.3); she smells nothing.
- **States:** Dormant → **Wander** (along lure paths) → **Lure** (a baby's crying, or soft weeping, from a spot ahead of you; she waits in ambush) → **Investigate** (noise or flashlight glimpse) → **Stalk** (follows out of sight, peeks from behind trees and corners; the Director plays this up) → **Chase** (5.8 m/s upright, 7.2 m/s in brief all-fours bursts, 4 s at most; you can't outrun her in the open, so break line of sight, hide, or use iron) → **Search** (checks hiding spots near where she lost you) → **Retreat** (at dawn, or when repelled).
- **She learns:** every successful hide in a given spot type raises her check probability for that type (+20%, capped at 80%). Repeated routes get ambushed. She reacts to your flashlight habits.
- **Tell:** **backward footprints**. Her prints point *opposite* to her travel. Reading them right tells you where she went.
- **Counters:** iron, hiding, breaking line of sight, temple bells. Fire does nothing to her.
- **Pacify (optional, Night 3):** find her daughter's silver **payal** (anklet) in the ledger room and leave it at the baoli steps with a lit diya. From then on she never *kills*: she catches, screams, and releases you (a fear spike and a stun). Her final appearance changes in the endings.
- **As built (P13):** she's abroad 20:00–04:30, spawned out of your sight on the navmesh (25–55 m) or kept by the runtime; within 60 m she's near (a body, senses, a brain), out to 250 m she walks the roads abstractly, beyond that she's gone. **Senses** as above: a 75° cone, 30 m, 40 m when you're lit, 6 m when you crouch in the dark, through a clear line of sight (your eye, else your chest); she hears noises × 1.3, muffled by a wall between. Her awareness fills while she sees you (2 s at the cone's centre up close, slower at its edge and far off), jumps with each noise, holds 4 s, then fades; she investigates when suspicious (0.3) and hunts when alerted (0.75). **Wander:** legs about the night, kept within ~70 m of you. **Lure:** at a leg's end, sometimes (more often on routes you keep taking), a baby's cry from ~28 m ahead of you every 7 s, while she waits off to one side. **Investigate:** she walks to where she heard or glimpsed you, looks about, then calms, stalks (if she glimpsed you) or searches. **Stalk:** 12–22 m behind you, creeping. **Chase:** 5.8 m/s upright with all-fours bursts of 4 s at 7.2 m/s while she has you in sight (gentle mode: × 0.8); lost after 3 s out of sight. **Search:** the hide spots near where she lost you: the ones she saw you get into, then any that fooled her before (she remembers the very spot), then each other spot by her learned chance for its kind (20 % to begin with, +20 % each time that kind fooled her, at most 80 %), up to three, then a sweep; if she gives up while you're hidden near, that spot and its kind count as having fooled her. **Catch:** within 1.1 m and in sight (or found in a spot): her scream, then you die (the death screen). **Counters:** she opens doors on her way but can't pass a locked one; a nail in a door's frame stops her at the threshold; a nail brandished (used from the jhola) within 2 m drives her off and is spent; dawn sends her away. The bells and pacifying her come later (P14, P15). **Her body (P13.5):** 1.86 m, too thin, arms too long, a dirty off-white sari with a torn, mud-stained hem and a faded red border, the pallu over her left shoulder, long black hair over her face to her chest. She walks with her feet planted, slightly crouched, hips swaying, arms limp; runs low and leaning; her 7.2 m/s bursts are an all-fours scuttle with her head bent back up to watch you. Her feet point backwards. The wronger she is (stalking, hunting), the more she stutters (a freeze, then suddenly further on), twitches, breaks her cadence, and the further her head turns, snapping round past natural limits. **Her prints (P13.8):** opposite to her travel, alternating, a step apart (longer when she runs), each her own foot turned round (the big toe on the outside of the trail, which no one walking backward leaves); in mud whatever the weather, on forest floor, grass and gravel by the ground's wetness, never on roads, stone, floors or in puddles; dark and wet with a pale rim, readable in the torch's pool; they fade over about four minutes; her all-fours bursts leave none.

### 8.2 Pishach: the Pack
- **Zones:** Kaal Ghat, the riverbank, the PHC morgue, low forest by the river. Night 2 onward.
- **Group:** 3–5, with one alpha. **Poor sight** (60°, 10 m), **excellent hearing**, and **scent tracking**: they follow your path from the last 30 s.
- **Tactics:** an alpha-led encirclement. Two flank wide, one holds and screeches to draw your light, one closes from behind.
- **Light-averse:** the focus beam freezes one for 3 s; fire makes them flee at 4–6 m; they won't cross salt. Normal light only slows them by 20%.
- **Harm:** wound, then death (§7.7).
- **As built (P14.4):** packs of 3–5 with one alpha, abroad 20:00–04:30 from Night 2 in their zones (Kaal Ghat, the riverbank, the PHC morgue, low forest down the river). Poor sight (60°, 10 m; 14 m on a lit player), hearing × 1.5, and your last 30 s of path to follow. They ring you: the alpha holds the front and screeches every 5–8 s to draw your light, two flank wide, one or two close from behind, the ring tightening from 9 m to 4 m over 20 s. One strikes at a time, only from outside your view, then runs back out. The first blow wounds, a second while wounded kills. The focus beam freezes the one it holds for 3 s (arms over its face, trembling; it can't be refrozen for 2 s after); a diya's fire drives them out of its circle; salt stops them; ordinary light slows them by 20 %. Gaunt, dark ash-grey, crouched low, ribs and spine showing, long arms that become front legs at a run, eyes that throw the torch back.

### 8.3 Nishi: the Caller
Invisible. Purely audio and psychological, plus a single-frame silhouette if you break the rule. Rules in §7.9.

### 8.4 The Listeners
- Nearly 1,900 shades, rendered as instanced silhouettes and impostors with wet-cloth sheen, placed authentically: by radios, at stalls, on beds, in the cinema seats.
- **Inert** except during the Midnight Broadcast. Then, **while unobserved** (out of the frustum or occluded), they move toward you at up to 2.5 m/s and freeze the instant they're seen. Their heads all turn toward the nearest radio.
- **Grab** effect (§7.7). Diyas keep them at 6 m.
- **As built (P14.6):** 336 of them so far (the dhaba's hall and charpai, the tea stall, the radio shop, before the shut shops, the mandir's platform, a crowd at the chowk turned to the radio shop, the bus stand, the road verges), all still until the broadcast. Awake (P15.5 wakes them), those out of view or behind walls within 90 m close in at up to 2.5 m/s and freeze the moment you see them; their heads turn to the nearest radio. A lit diya holds them 6 m off. A grab maxes your heart and throws you 30 m back into the darkest spot near, facing the way you were.

### 8.5 The Vetala
It is not a chase monster except during the Night 5 mast climb (scripted pursuit: it crawls the lattice above and below you; lightning frames it). Otherwise it's a presence: radio interruptions, the banyan scene, riddles, the true-voice games.

### 8.6 Apparitions (Director-only)
A woman at the end of a corridor (Sharda, never fully lit), a child in a school uniform (young Vikram), reflections that lag behind you, a radio that's tuned when you look back. They vanish when approached or looked at for 1.5 s.

## 9. Horror Director
A Left 4 Dead-style pacing system that keeps fear rhythmic rather than constant.
- **Tension (0–1)** is built from fear BPM, creature proximity, time since the last scare, darkness, story intensity tags, and recent deaths (inverted).
- **Pacing states:** **Relax** (60–120 s: ambient only, small sounds, safe exploration) → **Build** (60–180 s: distant signs, footprints, static spikes, stalk behaviour, apparitions) → **Peak** (20–60 s: a chase, a pack encirclement, or a jump scare; at most one jump scare per Peak) → **Fade** (30 s: the threat withdraws and the music recedes).
- **Budgets and cooldowns:** jump scares at most 1 per 6 min and never within 90 s of another major scare. No scares during riddles, documents open, menus, or the first 20 s after a load. Per-scare cooldowns; repeating the same scare within 20 min is forbidden.
- **Spawning:** always out of line of sight, ≥25 m away, behind occluders, on the navmesh, never inside safe radii.
- **Adaptive:** after 2 deaths in 10 min, Relax lengthens ×1.5 and the Chudail's chase speed drops 10% for 5 min (invisible mercy).
- **Story overrides:** authored sequences can lock the Director, script a state, or reserve scares.
- **As built (P14.2–P14.5):** tension is the heart's fear, a creature within 40 m, darkness, the story's intensity and the quiet since the last scare, less after recent deaths. Relax 60–120 s (×1.5 under mercy) → Build 60–180 s (sooner to Peak if tension holds high, or at once if something gives chase) → Peak 20–60 s (held while a chase lasts, up to 2 min) → Fade 30 s, when anything not hunting withdraws. Relax plays only small ambient sounds (every 45–90 s); Build adds the environmental, apparition, audio-psych, object-memory and the very rare meta scares (every 18–40 s), and brings the Chudail in at night if she's not abroad (never on the Pishach's ground; told roughly where you are, 18–35 m off, once a minute, so she stalks: the chase is Peak's) and, from Night 2 in their zones, a Pishach pack; Peak's main event comes 3 s in: the Chudail told exactly where you are, else a jump scare, else a major scare. Hallucinations (apparitions) come at fear's chance in Build and Peak. A Nishi is sent in Build or Peak to the lonely, afraid and in the dark. Budgets as above; the Director runs only in the open world, and none of it with `?nocreatures`. 29 scares at launch (§9.1's classes, all of them).

### 9.1 Scare taxonomy (data-driven library, 25+ at launch)
| Class | Examples |
|---|---|
| Ambient | distant crying, footsteps on a tin roof, a dog barking that stops abruptly, a bicycle bell |
| Environmental | a door slams, a streetlight dies in sequence toward you, a ceiling fan starts spinning, a radio switches on in a locked shop |
| Apparition | Sharda's silhouette, the child, a Listener standing where none was |
| Audio-psych | the Nishi call; the radio saying your *current location*; your own footsteps continuing after you stop |
| Object-memory | an object moved when you look back; a photo turned face-down; a chai cup steaming |
| Jump (rare) | Chudail drops from a tree, a Pishach bursts from a pyre, a face in the PCO booth glass |
| Meta (very rare) | the pause menu's radio dial drifts to 1008 kHz; the save-slot name flickers to "VIKRAM NEGI — 1986" |

## 10. Narrative delivery
- **First person always.** No cutscenes leave the player's eyes. Scripted beats use gentle camera nudges, input slowdown (not lockout, where possible) and audio.
- **The 25 tales** (*Kahaniyan*, after Baital Pachisi): each one is a townsperson's story from before the Night (the tailor who sewed shrouds in advance, the cinema projectionist who looped a film, the schoolteacher who hid children in the bell tower, Gurnam the trucker, Kamini…). Each ends with a small moral question, as the Vetala's tales do. Sources: ghost broadcasts (12), cassette tapes (5), letters (5), environmental readings (3). **Tale 25, "The King Who Did Not Answer,"** teaches the silence rule. Collecting a tale restores that person's name to the memorial in Ending C.
- **Documents:** about 40 letters, ledger pages, PHC files, telegrams, diaries, posters, in Devanagari with an English translation toggle and different handwriting and typewriter styles.
- **Ghost broadcasts:** about 20, location- and time-gated, with radio DSP, subtitled.
- **The register loop:** a hidden frequency plays Sharda reading the 1,913 names in alphabetical order. Attentive players notice the gap: "...Neelam Negi... Vimla Pant..." *where Vikram Negi should be.*
- **Phone calls:** PCO phones and the exchange ring with Bhola, Jaiswal, and impossible callers.
- **Environmental vignettes:** frozen 1986 moments. A wedding *mandap* half-decorated; a classroom with "Shravan" chalked on the board; a kitchen with dal burnt black in the pot.

## 11. UI / UX (diegetic first)
- **No minimap, no quest markers.** A **hand-drawn map** (Bhola's) gains your annotations as you discover places. There's no player arrow; you're placed only when you stand near a known landmark.
- **Wristwatch** (raise your wrist with T): the time, plus the 23:55 hold, diegetically.
- *As built (P11.8):* the watch's seconds hand stops and twitches at the 23:55 hold, its glass misting. Bhola's map is drawn as the valley is seen in the game (north up, the sun's side on the left: the §6.1 sketch mirrored), in his blue ballpoint with Devanagari labels for the places he knows; the player's pencil adds the places found.
- **Prompts:** a tiny glyph and verb near the reticle ("Open", "Read"), with a hold ring for hold actions. An option hides prompts entirely.
- **Inventory:** the jhola opens onto a cloth laid in the lower screen, items as small 3D renders, the radio and torch shown "in hand".
- **Menus:** the **title screen is a radio** on a rainy windowsill. Tuning the dial selects *Naya Khel* (New Game), *Jaari Rakhein* (Continue), *Load*, *Settings*, *Credits*. Labels are bilingual. **Pause:** the screen fills with static, and the menu is the radio dial.
- **Subtitles:** on by default, sized and backed for readability, with speaker names and a [radio] tag.
- **Accessibility:** remapping, hold/toggle for sprint and crouch, FOV, reduce motion (no head-bob, reduced shake), photosensitivity mode (lightning and strobes softened; a dying torch flickers slower and shallower, at most 1.5 flashes a second), subtitle size and background, colour-blind-safe UI glyphs, mouse smoothing, an optional "gentle" difficulty (slower chases, more supplies).

## 12. Audio direction
- **Binaural and intimate:** HRTF spatialization, occlusion and indoor reverb. Silence is a tool.
- **Monsoon soundscape:** rain on leaves, tin and slate (by surface), dripping, swollen streams, wind in deodars, insects, frogs, distant thunder.
- **Radio:** AM band-limiting (300 Hz–3.4 kHz), fading, heterodyne whistles, static that responds to creatures. Sharda's voice is close-mic warm when "real" and slightly doubled when it's the Vetala.
- **Music:** sparse. Drones, detuned harmonium, sarangi and shehnai fragments, a tanpura bed that bends out of tune as fear rises. **Sharda's lullaby** is the main theme: hummed, played on a music box, reversed in Other Kalaghat, sung whole only in Ending C.
- **Language:** Hindi and Hinglish voice, English subtitles. The Kumaoni flavour is light and respectful.
- **As built (P9):** procedural first (ADR-0018): rain from leaves to tin by place, wind in the gusts, crickets and monsoon frogs by zone and by night (the crickets hush in a downpour, the frogs swell), the Syahi Gad, owls in the deodars, jackals on the open slopes, the town's dogs and creaking timber, thunder by distance; footsteps by surface (soaked forest floor squelches, puddles splash where they're drawn); room, forest, valley and town acoustics; the radio's AM chain; a tanpura bed that sours with fear; Sharda's lullaby on a music box (an original pentatonic melody); stingers for scares; voice lines ducking the rest, with subtitles. Recorded: Kenney's CC0 footsteps, doors and creaks.

## 13. Visual direction
- **Palette:** monsoon greens and slate greys, desaturated; warm 3000 K torchlight; **sodium orange** streetlights; the CRT-green glow of the exchange; red aviation lights on the mast as the recurring "eye".
- **Materials:** peeling pastel lime-wash (sky blue, mint, pink), wet slate, rusted tin, moss, mildew blooms, soot, hand-painted Devanagari signs (fictional shops), cinema posters (fictional films), wall calendars with *generic* devotional art.
- **Darkness:** nights are truly dark but silhouettes stay readable. You get by with moonlight, sky glow and your torch; exposure is fixed per scene, never auto-brightened into grey.
- **Other Kalaghat:** inverted lighting (lit from below), orange haze, upward rain, a VHS-like chroma bleed.
- **Period props, 1997 (all fictional brands):** a boxy 1980s sedan and a jeep, a scooter, a bicycle with a carrier, STD/PCO booths, rotary phones, transistor radios, a two-in-one cassette player, a CRT TV with a rabbit-ear antenna, tin trunks, steel almirahs, charpais, kerosene lanterns, pressure stoves, steel tiffins, yellow-and-white milestones, hand-pumps, electric poles with sagging wires.

## 14. Cultural care
- Temples and rituals are **sanctuaries**, never mocked or desecrated for shock. The creatures come from folklore, not deities.
- Death rites are portrayed with dignity. The horror is that they were *denied*.
- Disease and grief are handled seriously, without exploitation. A content warning at start covers death, disease, child endangerment and suicide-adjacent themes (Kamini).
- No real brands, organisations, political parties or living people. *Jan Vani* is fictional.

## 15. Content scope (launch)
| Content | Count |
|---|---|
| Chapters | Prologue + 5 nights + epilogue |
| POIs | 10 (per §6.2) + 8 roadside shrines |
| Tales | 25 |
| Riddles | 5 |
| Documents | ~40 |
| Ghost broadcasts | ~20 |
| Creatures | Chudail, Pishach (pack), Nishi, Listeners, Vetala (scripted), apparitions |
| Scares | ≥ 25 library entries |
| Endings | 3 + 1 secret + real-midnight egg |
| Voice lines | ~250 short lines (see `docs/VOICE_SCRIPT.md`, created in Phase 15) |
