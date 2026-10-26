# ADR-0016: Weather and atmosphere: real-time blends, analytic fog, stateless particles, lightning on the key light
- **Status:** Accepted
- **Date:** 2026-10-26 · **Phase:** P7
- **Refines:** ARCHITECTURE §8 (events), §9.1 (wetness), §9.2 (volumetric light), §9.4 (weather, fog, rain, lightning, particles), PRD §6.1 (volumetrics, rain, particles per tier)

## Context
Phase 7 brings the monsoon: a weather state machine, fog, light shafts, rain, wet surfaces, lightning and ambient particles (BUILD_PLAN P7). What shaped the design:
- **The fog and the wetness touch every lit material**, and the near terrain already samples 10 of a fragment stage's 16 textures on High (plus up to 6 shadow maps, ADR-0015). Anything they add must be ALU, not textures.
- **Adding a light, or a shadow map, recompiles every lit material** and counts against the 6-a-material shadow cap.
- **The clock holds at 23:55** until the night's broadcast: game time stops while play goes on.
- **Draw calls are tight on WebGL Low** (106 of 120 after P6), and every feature must work on WebGL2, which has no compute.
- **Photosensitive players** need lightning that never strobes (GDD §11, WCAG 2.3.1).

## Decision
- **The weather blends in real seconds, not game time**, at GameRoot level next to the clock (every level has it). Each parameter moves inside its own window of a blend (clouds first, rain later; mirrored on the way back), and the surfaces' wetness chases the weather's at soak and dry rates. The Director holds a state (`override`/`release`), and `?weather=` pins one. A `weather` SaveSlice.
- **Fog is three's `scene.fogNode` with our own optical depth**: an exp² haze in a slab above the eye, plus an exactly integrated exponential ground layer broken into drifting patches by ALU noise. It also fogs the sky along its ray. No fog textures.
- **Volumetric light is a post effect** (hdr stage, every tier): equiangular samples per packed spot light, clipped to its range sphere and the scene depth. Medium and up use a half-resolution target with the tier's steps; Low takes 3 samples inline. Not BUILD_PLAN's cone mesh for Low: seen from the torch's own apex, a cone draws as a hard-edged tube.
- **Rain is stateless instances on both backends**: each drop is a hash of its index, moved by the accumulated fall and drift and wrapped round the camera. There is nothing to simulate, so compute would add nothing. Shelter boxes (level data, later buildings) cull drops; splashes land where a physics ray from above hits.
- **Wetness everywhere through one helper**: `wetMaterial` darkens by porosity and lowers roughness on any node material; glTF models get a node-material copy. Puddles in road potholes, wheel ruts and terrain flats carry an ALU ripple normal. **No SSR on any tier**: it needs normal and roughness from every material (the scene pass writes colour and depth only), and the environment holds only a dark sky. Reflections are the sky environment plus the lights' specular.
- **Lightning drives the existing key light**: while a flash outshines the moon, the key light turns toward the strike's cloud with the flash's light, so its cascaded shadows fall from that side. It also adds to the fill, to the clouds (new sky uniforms, so the environment and wet surfaces flash) and to the fog (so the rain). No second shadowed light. A strike's strokes flicker; in **photosensitivity mode** it is one smooth swell at 35 %, at least 8 s apart. Thunder is an event `distance / 343 m/s` later (P9 plays it).
- **Ambient particles are stateless or pre-planned instances**, and each sets its instance count to 0 while it has nothing to show (three issues no draw call): motes (fireflies, dust), eave drips planned along shelters' roof edges, and mist sheets planned along the river's centreline. Shared engine pieces: the shelter registry with its packed TSL test (`engine/render/shelters.ts`) and the packed spot lights at a point (`tsl/packed-lights.ts`).

## Consequences
- ✅ A storm at night costs within `gpuMs` noise at High for rain, wetness, lightning and particles each; the volumetric light is the expensive part (Ultra +2.1 ms at 1280×800). P7.8's perf route numbers are in the session log.
- ✅ No new textures in lit materials, no new lights, no new shadow maps: no recompiles during play, and the 16-texture and 6-shadow caps still hold.
- ✅ WebGPU and WebGL draw the same pictures (the P7.8 matrix differs by < 0.3 % in brightness).
- ⚠️ Wet surfaces reflect only the sky and the lights' highlights, not the lit world (no lamp heads or windows in reflections). If P8's GTAO brings a normal MRT, SSR on Ultra is worth a new look.
- ⚠️ The moon's glint on wet roads stays sharp under full cloud (a directional light's specular can't be widened per light); it is dimmed by the weather's `light`.
- ⚠️ No visible lightning bolt yet: the sky flashes. P8.6's slice may want one (a ribbon on the far plane like the sky mesh).
- ⚠️ Fireflies keep to a band round the player's height, not the ground's: on slopes some sit inside the hill, hidden by depth.

## Alternatives considered
- **Weather blends on game time:** a change would freeze through the 23:55 hold, with rain stuck halfway.
- **Fog noise from the shared noise texture:** cheaper ALU, but one more texture in every lit material, past the 16-sampler limit on High.
- **Compute-simulated rain on WebGPU with an instanced fallback:** two paths to keep equal, for drops that need no state.
- **A second directional light for lightning:** another shadow map in every material (over the cap on Ultra) and a recompile when added; toggling its intensity instead still costs the map.
- **Screen-space reflections on Ultra:** a normal/roughness MRT from every material and a second full-screen march, for a world that is mostly dark.
- **Soft particles for the mist (depth fade):** needs the scene depth in a transparent material on both backends; narrow sheets fading toward their edges and edge-on avoid most of the hard lines.
