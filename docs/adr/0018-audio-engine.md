# ADR-0018: The audio engine: procedural first, one graph, fades at every edge
- **Status:** Accepted
- **Date:** 2026-10-27 · **Phase:** P9
- **Refines:** ARCHITECTURE §16 (audio), §4 (workers may import `engine/audio/dsp`), §8 (`scare:triggered`), ADR-0004 (the audio container: Opus in WebM)

## Context
Phase 9 builds the game's sound (BUILD_PLAN P9.1–P9.9). What shaped the design:
- **No sound designer and few free recordings.** CC0 libraries cover footsteps and household sounds (Kenney) but not a Kumaoni monsoon night: rain on tin, swollen streams, monsoon frogs, jackals, an AM radio. The good free libraries (Sonniss, Freesound) need a login or a manual download (MANUAL_SETUP M9.1).
- **Browsers start audio suspended** until a gesture, Safari interrupts it, and a context that stops or starts mid-waveform clicks at the device.
- **The CPU budget is small:** PRD §6 gives audio ≤ 0.5 ms of main-thread time per frame; the audio thread must also leave room for the renderer (on CI's software GL even a little extra load per page pushed specs over their limits).
- **Claude can't listen.** Every sound must be checkable by measurement: levels, band energy, spectrograms.

## Decision
- **Procedural first.** Beds and calls are synthesized: rain (a Poisson stream of noise taps through broad bandpasses with splats over a filtered wash, leaves to tin; at first the drops were struck resonators, and thousands of tiny rings a second sounded like glass, so a drop must never have a pitch), wind, insects, frogs, the river, a tanpura drone, the heartbeat, owl, jackals, dogs, thunder by distance, splash and squelch, the music box and the stingers, and the reverb's impulse responses. The DSP is pure TypeScript in `engine/audio/dsp/` (unit-tested; offline renders checked as spectrograms). Continuous sources run in **one AudioWorklet module**; one-shots and impulse responses render once in **a Web Worker** (`workers/audio-synth.worker.ts`) at load, so the main thread never synthesizes. Recordings (Kenney CC0: footsteps, doors, creaks; two test voice lines) come through the asset pipeline as **Opus in WebM** (ADR-0004 amendment) and a sound bank.
- **One graph:** bus faders → bus ducks → master volume → glue compressor → limiter → fade → destination. The context runs only while the game plays, the tab is visible and the window focused; every stop **fades the output to silence first** and every start resumes silent and fades in (`tests/e2e/audio.spec.ts` records the output and checks every edge into and out of silence). One-shots go through a **32-voice pool** stealing by priority, then audibility, then age.
- **Spatial:** HRTF panners per emitter, the listener on the camera, positions sent only when they move; **occlusion from a ray budget** (3 rays per emitter, 9 a frame, round-robin, static geometry only) driving a lowpass and a gain.
- **Zones from data, not volumes painted by hand:** the ambience's zones are the world's biome circles (blended exactly as the terrain blends their ground), the river's course and the interiors' ambient volumes; the reverb's space follows the dominant zone, or an enclosed volume. Crossfades come from easing the zone weights, and the reverb crossfades its **inputs**, so the old space's tail rings out.
- **What's drawn is what's heard:** footsteps on terrain hear the puddles the terrain material draws (its MaterialX noise ported to the CPU), and the drawn wetness, not the simulation's.
- **The radio is a chain, not a filter preset:** a waveshaper before the 300 Hz–3.4 kHz band, signal-driven fading and static, a heterodyne whistle when detuned; the screen's radio static is its interference, and an off radio is silent (GDD §7.3).
- **Events drive sound:** footsteps, landings, thunder, lights-out and the new `scare:triggered` come over the event bus; voice lines duck music and ambience while they speak; subtitles are timed on the audio clock and published to a store only when they change.

## Consequences
- ✅ A full soundscape in 520 KB of recordings; everything else is code that can be tuned in content files and measured in tests (levels per weather, occlusion tilt, radio band, ducking, crossfade smoothness, click-free pauses).
- ✅ Idle cost is small: all idle beds together are about 1 % of a core on the M4 Pro; the main-thread systems run at 5–20 Hz except the listener and the heartbeat. What made it so: **silence must be structural**. A gain eased to 0 still sends zeros Chromium renders (and convolves), so silent layers are detached from their bus (`engine/audio/gate.ts`) and unused reverb spaces stop being fed: the whole tab's audio went from ~25 % of a core to ~3–8 %.
- ⚠️ Synthesized animals and thunder are recognisable but not field recordings; Sonniss or Freesound recordings can replace layers later through `source: manual` (MANUAL_SETUP M9.1).
- ⚠️ Road puddles (potholes, ruts) aren't known on the CPU: soaked asphalt splashes in a hashed share of spots (Known Issues).
- ⚠️ Every page load now renders a few seconds of audio in a worker; on CI's software GL that made near-limit specs time out, so the e2e runs in three shards and those specs are `test.slow` on CI.
- ⚠️ No human has listened yet: MANUAL_SETUP M9.2 asks the owner to listen in Safari and Firefox.

## Alternatives considered
- **Sample libraries for everything:** the free CC0 coverage of an Indian monsoon night is thin, the good libraries need the owner's downloads, and a large library would blow the download budget. Kept as an upgrade path, not a dependency.
- **Synthesizing one-shots on the main thread:** a few hundred milliseconds of main-thread work at load. An OfflineAudioContext would need the DSP wrapped as worklet processors as well, for no gain over a worker calling the pure functions.
- **One convolver whose buffer is swapped:** swapping a long impulse prepares its FFT partitions on the main thread and cuts the tail; a convolver per space with silent inputs costs nothing while unused (Chromium skips a convolver whose input is silent past its tail).
- **A sidechain compressor for ducking:** signal-driven ducking pumps with the voice's envelope; ducking by state (a line is speaking) is steady and testable.
- **AAC in .m4a:** decodes everywhere tested too, but WebKit keeps the encoder's padding, so loops would gap (ADR-0004).
