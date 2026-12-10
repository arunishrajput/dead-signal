import { SOUND_LOOPS } from '@content/audio/loops';
import { DOCUMENTS, isDocumentId } from '@content/documents';
import { isItemId } from '@content/items/items';
import { BROADCASTS } from '@content/narrative/broadcasts';
import { CHAPTERS } from '@content/narrative/chapters';
import { DOOR_BARS, DOOR_OPENINGS } from '@content/narrative/doors';
import type { FlagKey } from '@content/narrative/flags';
import { isFlagKey } from '@content/narrative/flags';
import { LAMP_RULES } from '@content/narrative/lamps';
import { MAST_LADDER_OPEN } from '@content/narrative/mast';
import { RIDDLES } from '@content/narrative/riddles';
import { SEQUENCES } from '@content/narrative/sequences';
import { TRIGGERS } from '@content/narrative/triggers';
import { STATIONS } from '@content/radio/stations';
import { SCARES } from '@content/scares/library';
import type { DocumentId } from '@content/schemas/document.schema';
import type { PoolDef } from '@content/schemas/pool.schema';
import { TALES } from '@content/tales/tales';
import { AI_TUNING } from '@content/tuning/ai';
import { CAMERA_TUNING } from '@content/tuning/camera';
import { DIRECTOR_TUNING } from '@content/tuning/director';
import { FEAR_TUNING } from '@content/tuning/fear';
import { FLASHLIGHT_TUNING } from '@content/tuning/flashlight';
import { HIDING_TUNING } from '@content/tuning/hiding';
import { INTERACTION_TUNING } from '@content/tuning/interaction';
import { MAP_TUNING } from '@content/tuning/map';
import { MAST_TUNING } from '@content/tuning/mast';
import { OTHER_TUNING } from '@content/tuning/other';
import { RADIO_ITEM_TUNING } from '@content/tuning/radio-item';
import type { SaveSlotId } from '@content/tuning/save';
import { SETTINGS_TUNING } from '@content/tuning/settings';
import { STORY_TUNING } from '@content/tuning/story';
import { WOUND_TUNING } from '@content/tuning/wound';
import { parseHhmm } from '@engine/core/clock';
import { createFrameLimiter } from '@engine/core/frame-limiter';
import { log } from '@engine/core/log';
import { createScheduler } from '@engine/core/scheduler';
import { SchedulerContext, SchedulerDriver } from '@engine/core/scheduler-react';
import { DebugTools } from '@engine/debug/DebugTools';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import { createRng } from '@engine/procgen/rng';
import type { Backend } from '@engine/render/backend';
import { PostRenderer } from '@engine/render/PostRenderer';
import type { QualityStore } from '@engine/render/quality';
import { effectivePixelRatio } from '@engine/render/quality';
import type { DeviceLoss } from '@engine/render/renderer';
import { createRenderer } from '@engine/render/renderer';
import { useDevicePixelRatio } from '@engine/render/useDevicePixelRatio';
import { Warmup } from '@engine/render/Warmup';
import type { ApplyResult } from '@engine/save/manager';
import type { SaveFile, SaveStorage } from '@engine/save/types';
import type { Catalogue } from '@react-three/fiber';
import { Canvas, extend } from '@react-three/fiber';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three/webgpu';
import { useStore } from 'zustand';
import { Creatures } from './ai/Creatures';
import type { CreatureKind } from './ai/creature';
import { createCreatureRoster } from './ai/creature-roster';
import type { CreatureRuntime } from './ai/creature-runtime';
import type { ScareService } from './ai/director/DirectorSystem';
import { DirectorSystem } from './ai/director/DirectorSystem';
import { SESSION_DEATHS, SESSION_SCARES } from './ai/director/deaths';
import { createDirector } from './ai/director/director';
import { FearSystem } from './ai/fear/FearSystem';
import { createFearState } from './ai/fear/fear';
import { createPlayerHabits } from './ai/habits';
import { registerHabits } from './ai/habits.system';
import type { ListenersApi } from './ai/listeners/Listeners';
import { Listeners } from './ai/listeners/Listeners';
import type { NishiApi } from './ai/nishi/NishiSystem';
import { NishiSystem } from './ai/nishi/NishiSystem';
import { Scares } from './ai/scares/Scares';
import { chudailSpares } from './ai/spares';
import { AssetProvider } from './assets/AssetProvider';
import { createLightning, registerLightning } from './atmosphere/lightning';
import { createOtherWorld } from './atmosphere/other-world';
import { createGameTime, registerGameTime } from './atmosphere/time';
import { createWeather, parseWeatherId, registerWeather } from './atmosphere/weather';
import { AudioScene } from './audio/AudioScene';
import type { RadioPort } from './audio/radio';
import { useGameAudio } from './audio/useGameAudio';
import { createGameEvents } from './events';
import { registerOverlayControls } from './input/overlay-controls';
import { useGameInput } from './input/useGameInput';
import { Interaction } from './interaction/Interaction';
import type { Interactable } from './interaction/registry';
import { createInteractableRegistry } from './interaction/registry';
import { Examine } from './items/Examine';
import { ItemIcons } from './items/ItemIcons';
import { countOf } from './items/inventory';
import { exposeInventory } from './items/inventory-debug';
import { createInventoryService } from './items/inventory-service';
import { LevelScene } from './level/LevelScene';
import { resolveLevel } from './level/levels';
import type { LoadStep } from './loading';
import { createBroadcaster } from './narrative/broadcast';
import { registerBroadcast } from './narrative/broadcast.system';
import { chapterNow } from './narrative/chapters';
import type { ChapterManager } from './narrative/chapters.system';
import { createChapterManager, registerChapters } from './narrative/chapters.system';
import { evalCondition, hhmmToMinutes, inTimeWindow } from './narrative/conditions';
import { registerEndings } from './narrative/endings.system';
import { attachGenerator } from './narrative/generator-attach';
import { attachLocks } from './narrative/locks';
import { createNarrative, registerNarrative } from './narrative/narrative';
import { prefabMarker } from './narrative/places';
import { createRiddler } from './narrative/riddler';
import { registerRiddles } from './narrative/riddles.system';
import { StoryFigures } from './narrative/StoryFigures';
import type { SequencePorts, SequenceRunner } from './narrative/sequences';
import { createSequenceRunner } from './narrative/sequences';
import { registerSequences } from './narrative/sequences.system';
import { createSoundLoops } from './narrative/sound-loops';
import type { StoryFiguresApi } from './narrative/story-figures-api';
import { placeTriggers } from './narrative/triggers';
import { registerTriggers } from './narrative/triggers.system';
import { createWorldRules } from './narrative/world-rules';
import { registerDeathSequences } from './player/death.system';
import { createFlashlight } from './player/flashlight';
import { createHands } from './player/hands';
import { createHideSpots } from './player/hiding';
import type { PlaceFn } from './player/Player';
import { Player } from './player/Player';
import { createPlayerFx } from './player/player-fx';
import { createPlayerPose } from './player/pose';
import { createWound, registerWound } from './player/wound';
import { registerBells } from './protections/bells';
import { Mashaal } from './protections/Mashaal';
import { Protections } from './protections/Protections';
import { createWards } from './protections/wards';
import { createRadioItemState, wakeForSignal } from './radio/radio-item';
import { registerRadioItem } from './radio/radio-item.system';
import { placeStations } from './radio/stations';
import { createGamePost, POST_EXPOSURE, registerPostTuning } from './render/post';
import { registerBenchmark, registerDynamicResolution } from './render/resolution';
import type { ScreenFx } from './render/screen-fx';
import { registerScreenFx } from './render/screen-fx';
import { createGameSaveManager, registerGameSlices } from './save/game-saves';
import { createSavePort, registerSavePoints } from './save/save-points';
import { isSimulating } from './stores/flow';
import type { FlowStore } from './stores/flow.store';
import { startInventory } from './stores/inventory.store';
import { pausesWorld } from './stores/overlay';
import { closeOverlay, openOverlay } from './stores/overlay.store';
import type { PlayStores } from './stores/play-stores';
import { resetPlayStores } from './stores/play-stores';
import type { PlayerStatsStore } from './stores/player-stats.store';
import type { SettingsStore } from './stores/settings.store';
import type { SubtitlesStore } from './stores/subtitles.store';
import { recordWorldDeltas } from './stores/world-deltas.store';
import { discover } from './world/discovery';
import { createGroundGate } from './world/ground-gate';
import { registerMapAndWatch } from './world/map-watch.system';
import { ladderPoint } from './world/mast-ladder';
import { poolTargetY } from './world/pools';
import { createSurfaceMap } from './world/surface-map';
import { markerName } from './world/world-level';

// R3F builds JSX elements from this catalogue. The cast covers a library gap: the namespace also
// exports constants and functions, which `Catalogue` (constructors only) does not model.
extend(THREE as unknown as Catalogue);

// GDD §7.1 default FOV; a near plane close enough for walls at arm's length.
const CAMERA = { position: [0, 1.62, 6], fov: 75, near: 0.05, far: 500 } as const;

/** Choices in the debug panel's frame limit (0 = off). */
const FRAME_LIMITS = ['off', '60', '30', '24', '15'] as const;

const levelLog = log.logger('level');
const weatherLog = log.logger('weather');
const storyLog = log.logger('narrative');
const saveLog = log.logger('save');

/** Every callback must be stable: R3F creates the renderer once per mount. */
export type GameRootProps = {
  readonly backend: Backend;
  readonly quality: QualityStore;
  readonly flow: FlowStore;
  readonly settings: SettingsStore;
  /** Where the player's stats are published for the HUD (created by the app). */
  readonly stats: PlayerStatsStore;
  /** Where subtitles are published for the UI (created by the app). */
  readonly subtitles: SubtitlesStore;
  /** What play publishes for the HUD and the overlays (created by the app, P11). */
  readonly play: PlayStores;
  /** `?level=`: a level's id or short name (default: the greybox). */
  readonly level: string | undefined;
  /** `?spawn=`: a marker of the level to start at (open world: a POI, e.g. `bazaar`). */
  readonly spawn: string | undefined;
  /** `?seed=`: the open world's seed. */
  readonly seed: number | undefined;
  /** `?time=`: the clock's start time of day, `HH:MM`. */
  readonly time: string | undefined;
  /** `?weather=`: a weather state to hold (the schedule suspended). */
  readonly weather: string | undefined;
  /** `?debug`: profiling and overlays. */
  readonly debug: boolean;
  /**
   * `?nocreatures`: no Horror Director and no story spawns (no spawns, no scares; `__DS__.spawn`
   * still works).
   */
  readonly nocreatures?: boolean;
  /** `?quality=` pins the tier: no first-run benchmark, no dynamic resolution (P8.4). */
  readonly qualityPinned: boolean;
  /** Where saves live (IndexedDB in the browser, P12.2). */
  readonly saveStorage: SaveStorage;
  /** The save this session loads (validated as a file; its slices apply at mount), or null. */
  readonly restore: SaveFile | null;
  readonly onCanvas: (canvas: HTMLCanvasElement) => void;
  readonly onLoadStep: (step: LoadStep) => void;
  /**
   * The GPU device was lost; `snapshot` is every slice as it stood (null if one failed), so the
   * recreated scene goes on from there, not from the session's source save (P18.6).
   */
  readonly onDeviceLost: (loss: DeviceLoss, snapshot: SaveFile | null) => void;
  readonly onFatal: (error: unknown, source: string) => void;
  /** The save's required slices failed (it was quarantined): the session can't start from it. */
  readonly onLoadFailed: (reason: string) => void;
};

/**
 * The R3F scene of a running game, loaded as its own chunk (three, R3F and Rapier live here).
 * Remount it (new `key`) to get a fresh renderer.
 */
export function GameRoot(props: GameRootProps): ReactElement {
  const { backend, quality, flow, settings, stats, subtitles, play, level, seed, debug } = props;
  const startHhmm = props.time;
  // A new game with no debug start (`?spawn=`, `?time=`) starts the story: the Prologue (P16.1).
  const [storyStart] = useState(
    () => props.restore === null && props.spawn === undefined && startHhmm === undefined,
  );
  const { spawn } = props;
  const { onCanvas, onLoadStep, onDeviceLost, onFatal, onLoadFailed } = props;
  const [scheduler] = useState(() =>
    createScheduler({ onSystemError: (id, error) => onFatal(error, `system ${id}`) }),
  );
  // Systems unregister themselves on unmount; this only catches stragglers.
  useEffect(() => () => scheduler.clear(), [scheduler]);
  const input = useGameInput(scheduler, settings);
  // Null until created, and when Web Audio is unavailable (the game runs silent).
  const audio = useGameAudio(settings, flow);
  const [events] = useState(createGameEvents);
  // Listeners unsubscribe themselves; this only catches stragglers.
  useEffect(() => () => events.clear(), [events]);
  const [time] = useState(() => createGameTime({ events, startHhmm }));
  useEffect(() => registerGameTime(scheduler, time), [scheduler, time]);
  const weatherFlag = props.weather;
  const [weather] = useState(() =>
    createWeather({ events, time, pinned: parseWeatherId(weatherFlag) ?? undefined }),
  );
  useEffect(() => {
    if (weatherFlag !== undefined && parseWeatherId(weatherFlag) === null) {
      weatherLog.warn(`?weather=${weatherFlag} ignored: not a weather state`);
    }
  }, [weatherFlag]);
  useEffect(
    () => registerWeather(scheduler, weather, events, time),
    [scheduler, weather, events, time],
  );
  // Photosensitivity mode, read live (lightning, lamps, the torch: P18.5).
  const photosensitive = useCallback(
    () => settings.getState().accessibility.photosensitivity,
    [settings],
  );
  const [lightning] = useState(() =>
    createLightning({
      events,
      weather,
      gentle: () => settings.getState().accessibility.photosensitivity,
      rng: createRng('lightning', seed ?? 0),
    }),
  );
  useEffect(() => registerLightning(scheduler, lightning), [scheduler, lightning]);
  // The hands (P11.7: a raised radio) and the radio's audio once the scene layers have it.
  const [hands] = useState(createHands);
  // The torch and the radio's state live here, not in their systems: they're saved (P12.3).
  const [torch] = useState(() => createFlashlight(FLASHLIGHT_TUNING));
  const [radioState] = useState(() => createRadioItemState(RADIO_ITEM_TUNING));
  // What the creatures learn of the player (P13.3): saved, shared by every creature.
  const [habits] = useState(createPlayerHabits);
  // The heart (P14.1): saved; the fear system steps it and writes what it does to the view.
  const [fear] = useState(() => createFearState(FEAR_TUNING));
  const [playerFx] = useState(createPlayerFx);
  // The screen for systems registered before it exists (the death sequence's static).
  const screenFxRef = useRef<ScreenFx | null>(null);
  const [fearRand] = useState(() => {
    const rng = createRng('fear', seed ?? 0);
    return () => rng.next();
  });
  // The Horror Director (P14.2): saved; its system steps it inside the level. Scares come in P14.3.
  const [directorRand] = useState(() => {
    const rng = createRng('director', seed ?? 0);
    return () => rng.next();
  });
  // Test builds start it locked so specs aren't haunted; a spec unlocks it (`__DS__.director.lock`).
  const [director] = useState(() => {
    const d = createDirector({ tuning: DIRECTOR_TUNING, scares: SCARES, rand: directorRand });
    if (import.meta.env.MODE === 'test') d.lock(true);
    return d;
  });
  const [scarePort] = useState<{ current: ScareService | null }>(() => ({ current: null }));
  // The Listeners (P14.6): the story wakes them for the broadcast through this.
  const [listenersPort] = useState<{ current: ListenersApi | null }>(() => ({ current: null }));
  // The Nishi (P14.5): the Director and the story call through this.
  const [nishiPort] = useState<{ current: NishiApi | null }>(() => ({ current: null }));
  const [nishiRand] = useState(() => {
    const rng = createRng('nishi', seed ?? 0);
    return () => rng.next();
  });
  const [scareRand] = useState(() => {
    const rng = createRng('scares', seed ?? 0);
    return () => rng.next();
  });
  // A wound (P14.2b, GDD §7.7): the Pishach's first blow; not saved.
  const [wound] = useState(() => createWound(playerFx, events, WOUND_TUNING));
  useEffect(() => {
    const removers = [
      registerWound(scheduler, wound),
      exposeDebug('wound', {
        hit: (by = 'debug') => wound.wound(by),
        heal: () => wound.heal(),
      }),
      exposeDebugState('wound', () => ({
        wounded: wound.wounded,
        leftS: Math.round(wound.leftS * 10) / 10,
        speedScale: playerFx.speedScale,
      })),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [scheduler, wound, playerFx]);
  // The mercy's slower chases (GDD §9 "Adaptive"; deaths by wall clock outlive the session).
  const mercyChaseScale = useCallback(
    () =>
      SESSION_DEATHS.mercy(Date.now(), DIRECTOR_TUNING.mercy)
        ? DIRECTOR_TUNING.mercy.chaseScale
        : 1,
    [],
  );
  const [radioPort] = useState<RadioPort>(() => ({ current: null }));
  const [surfaces] = useState(createSurfaceMap);
  const [ground] = useState(createGroundGate);
  const [interactables] = useState(() => createInteractableRegistry(INTERACTION_TUNING.gridCellM));
  // The wards in force (P11.9's protections place them; P13's creatures read them).
  const [wards] = useState(createWards);
  // Hide spots (P13.7): built POIs add theirs; hiding places the player through the port.
  const [placePort] = useState<{ current: PlaceFn | null }>(() => ({ current: null }));
  // The memory of 1986 (P17.3): on, how long it's run and over how long its people fade.
  const [memory] = useState(() => ({ on: false, t: 0, fadeS: 60, living: true }));
  // The story's still figures (P17.2–P17.5: the Vetala, Sharda), published by `StoryFigures`.
  const [figuresPort] = useState<{ current: StoryFiguresApi | null }>(() => ({ current: null }));
  useEffect(
    () =>
      scheduler.register({
        id: 'narrative.memory',
        phase: 'update',
        order: 86,
        enabled: true,
        update: (_ctx, dt) => {
          if (!memory.on) return;
          memory.t += dt;
          const fade = Math.min(1, memory.t / memory.fadeS);
          listenersPort.current?.setMemory(memory.living ? 1 : 0, fade);
        },
      }),
    [scheduler, memory, listenersPort],
  );
  // Moves the player from game code (the Listeners' grab, P14.6).
  const placePlayer = useCallback(
    (x: number, y: number, z: number, yawDeg: number) => placePort.current?.(x, y, z, yawDeg),
    [placePort],
  );
  const [hideSpots] = useState(() =>
    createHideSpots({
      registry: interactables,
      events,
      habits,
      tuning: HIDING_TUNING,
      place: (x, y, z, yawDeg) => placePort.current?.(x, y, z, yawDeg),
      // A racing heart breathes louder in a hiding place (P14.7).
      bpm: () => fear.bpm,
    }),
  );
  useEffect(() => {
    const removers = [
      exposeDebug('hiding', {
        enter: (id: string) => hideSpots.enter(id),
        leave: () => hideSpots.leave(),
        list: () => hideSpots.list(),
      }),
      exposeDebugState('hiding', () => {
        const v = hideSpots.view;
        return {
          hidden: hideSpots.hidden?.id ?? null,
          kind: hideSpots.hidden?.kind ?? null,
          view: v.active
            ? {
                eye: [v.eyeX, v.eyeY, v.eyeZ],
                yawDeg: (v.yawRad * 180) / Math.PI,
                peek: v.peek,
                exposed: v.exposed,
                shade: v.shade,
                holding: v.holding,
                heldS: v.heldS,
                recoverS: v.recoverS,
              }
            : null,
        };
      }),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [hideSpots]);
  useEffect(() => () => hideSpots.dispose(), [hideSpots]);
  // The creatures in play (P13), for the radio's static and a nail held up at one.
  const [creaturePort] = useState<{ current: CreatureRuntime | null }>(() => ({ current: null }));
  const [roster] = useState(() => createCreatureRoster(creaturePort));
  const brandish = useCallback(() => creaturePort.current?.brandishIron() ?? false, [creaturePort]);
  // Temple bells stun creatures near (P14.2b, GDD §7.6).
  useEffect(
    () => registerBells({ events, creatures: creaturePort, night: () => time.night }),
    [events, creaturePort, time],
  );
  // The only writer of the inventory (P11.3); the jhola reaches it through `play.ports`.
  const [inventory] = useState(() => createInventoryService({ store: play.inventory, events }));
  // How the player changes the world (P11.10's world deltas; P12 saves them).
  useEffect(() => {
    const removers = [
      recordWorldDeltas(events, play.world),
      exposeDebugState('worldDeltas', () => play.world.getState()),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [events, play]);
  // A paper read in the world opens in the reader (P11.6).
  useEffect(
    () => events.on('document:found', (e) => openOverlay(play.overlay, 'document', e.documentId)),
    [events, play],
  );
  useEffect(() => {
    play.ports.inventory = inventory;
    const remove = exposeInventory(inventory, play.inventory);
    return () => {
      remove();
      if (play.ports.inventory === inventory) play.ports.inventory = null;
    };
  }, [play, inventory]);

  const resolved = useMemo(
    () =>
      resolveLevel(level, {
        spawn,
        seed,
        ...(storyStart
          ? { storySpawn: { poi: STORY_TUNING.newGame.spawn, yawDeg: STORY_TUNING.newGame.yawDeg } }
          : {}),
      }),
    [level, spawn, seed, storyStart],
  );
  // Starts at the spawn, so streaming loads the right place before the player first moves.
  const [pose] = useState(() =>
    createPlayerPose(resolved.level.spawn.position, resolved.level.spawn.yawDeg),
  );
  useEffect(() => {
    if (resolved.warning) levelLog.warn(resolved.warning);
  }, [resolved]);

  // The level's places for Bhola's map (the open world's POIs), and for a save's "where".
  const mapPlaces = useMemo(
    () =>
      (resolved.world?.layout.pois ?? []).map((p) => ({
        id: p.id,
        position: p.position,
        ...(p.pad ? { padRadiusM: p.pad.radiusM } : {}),
      })),
    [resolved],
  );

  // Saves (P12.3): the session's slices over a new game's state, then the loaded save's. Applied
  // in a layout effect, before anything reads that state: the R3F tree (the player's spawn at the
  // pose, streaming around it) mounts after this commit, and systems register in effects. The
  // play stores are the app's, so a new session puts them back to a new game's first.
  const { saveStorage, restore } = props;
  const [saves] = useState(() =>
    createGameSaveManager(saveStorage, { gameVersion: __APP_VERSION__ }),
  );
  const [applied] = useState<{ result: ApplyResult | null; done: boolean }>(() => ({
    result: null,
    done: false,
  }));
  // A device loss's snapshot: every slice now (the JS state outlives the GPU's), in memory only.
  const captureForLoss = useCallback((): SaveFile | null => {
    if (!applied.done) return restore;
    try {
      return saves.capture('device-loss');
    } catch (error) {
      saveLog.warn(`no snapshot at the device loss: ${String(error)}`);
      return restore;
    }
  }, [saves, restore, applied]);
  useLayoutEffect(() => {
    if (applied.done) return;
    applied.done = true;
    resetPlayStores(play);
    // The story's start carries the torch only (the Prologue: Bhola gives him the radio).
    if (storyStart && resolved.world) play.inventory.setState(startInventory(true), true);
    registerGameSlices(saves, {
      time,
      weather,
      pose,
      torch,
      radio: radioState,
      play,
      habits,
      roster,
      fear,
      director,
    });
    if (!restore) return;
    applied.result = saves.apply(restore);
    if (applied.result.kind === 'failed') {
      onLoadFailed(applied.result.failures.map((f) => `${f.key}: ${f.reason}`).join('; '));
    }
  }, [
    applied,
    saves,
    restore,
    play,
    storyStart,
    resolved,
    time,
    weather,
    pose,
    torch,
    radioState,
    habits,
    roster,
    fear,
    director,
    onLoadFailed,
  ]);
  // The story (P15): flags, the objectives graph, the diary's notes.
  const [narrative] = useState(() =>
    createNarrative({
      events,
      flags: play.flags,
      inventory: play.inventory,
      journal: play.journal,
      clock: {
        get night() {
          return time.night;
        },
        get minuteOfDay() {
          return time.clock.minuteOfDay;
        },
      },
      chapter: () => chapterNow(time.night, (k) => play.flags.getState()[k]),
    }),
  );
  // Kamini pacified (P17.1, GDD §8.1): her catch screams and lets go. And Night 1's first catch
  // (P18.7, the owner): she screams in his face and withdraws, teaching hiding without a death.
  const spares = useCallback(
    (kind: string) => {
      const r = chudailSpares(kind, {
        kaminiPacified: narrative.flag('flag:n3.kamini-pacified') === true,
        chapter: chapterNow(time.night, (k) => play.flags.getState()[k]),
        night1Spared: narrative.flag('flag:n1.spared') === true,
      });
      if (r.spareNight1) narrative.setFlag('flag:n1.spared');
      return r.spare;
    },
    [narrative, time, play],
  );
  // A story game (P16.1): the bars and gates that only the story's own start sets apply.
  useEffect(() => {
    if (storyStart && resolved.world) narrative.setFlag('flag:story.begun');
  }, [storyStart, resolved, narrative]);
  // A paper read gives its tale and sets its flag (P16.7: a letter's tale, a file's discovery).
  useEffect(
    () =>
      events.on('document:found', (e) => {
        const def = DOCUMENTS.get(e.documentId as DocumentId);
        if (def?.tale && !play.inventory.getState().tales.includes(def.tale)) {
          inventory.addTale(def.tale);
          // A reading in the world (P17: the ledger, the envelope, the height marks) or a letter.
          const via = TALES.find((t) => t.id === def.tale)?.source === 'world' ? 'world' : 'letter';
          events.emit('tale:collected', { taleId: def.tale, via });
        }
        if (def?.flag && isFlagKey(def.flag)) narrative.setFlag(def.flag);
      }),
    [events, play, inventory, narrative],
  );
  // Standing water (P17.1): the level the story asks of a pool (the world eases to it).
  const [poolTarget] = useState(
    () => (def: PoolDef) => poolTargetY(def, (c) => evalCondition(c, narrative.context())),
  );
  // Doors the story bars from the other side (P16.1): read at a try (no rebuild).
  const [doorBarred] = useState(
    () => (doorId: string) =>
      DOOR_BARS.some((b) => b.door === doorId && evalCondition(b.while, narrative.context())),
  );

  useEffect(
    () =>
      registerNarrative(scheduler, narrative, {
        flags: play.flags,
        journal: play.journal,
        chapter: () => chapterNow(time.night, (k) => play.flags.getState()[k]),
      }),
    [scheduler, narrative, play, time],
  );
  // The habits tracker (routes, the torch); `__DS__.state().ai.habits`.
  useEffect(
    () => registerHabits(scheduler, { habits, pose, events, tuning: AI_TUNING, torch }),
    [scheduler, habits, pose, events, torch],
  );
  // Death (P12.7): the creatures (P13–P14) and falls say so; the flow goes to `dead`.
  useEffect(() => {
    const removers = [
      // The killer's sequence first (P14.8), then the death screen.
      registerDeathSequences(scheduler, {
        events,
        pose,
        fx: playerFx,
        screen: () => screenFxRef.current,
        onDead: () => {
          closeOverlay(play.overlay);
          flow.getState().send('die');
        },
      }),
      exposeDebug('kill', (cause = 'debug') =>
        events.emit('player:died', { cause, pos: { x: pose.x, y: pose.y, z: pose.z } }),
      ),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [events, flow, play, pose, scheduler, playerFx]);
  // Saving in play (P12.4): the port the shrine's slot list calls, the shrines and the autosave.
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const savePort = useMemo(
    () =>
      createSavePort({
        manager: saves,
        scheduler,
        canvas: () => canvasRef.current,
        time,
        here: () =>
          discover(mapPlaces, pose.x, pose.z, play.map.getState().discovered, MAP_TUNING).here,
        flow,
        events,
      }),
    [saves, scheduler, time, play, flow, events, mapPlaces, pose],
  );
  useEffect(() => {
    play.ports.saves = savePort;
    const removers = [
      registerSavePoints({
        events,
        overlay: play.overlay,
        deltas: play.world,
        flow,
        autosave: savePort.autosave,
        // An autosave waits for a running scene (P18.6: a load skipped it).
        busy: () => sequenceRef.current?.running != null,
      }),
      exposeDebug('save', {
        save: (slot: SaveSlotId) => savePort.save(slot),
        autosave: () => savePort.autosave(),
        slices: () => saves.slices(),
        list: () => saves.list(),
        applied: () => applied.result,
      }),
    ];
    return () => {
      for (const remove of removers) remove();
      if (play.ports.saves === savePort) play.ports.saves = null;
    };
  }, [savePort, play, events, flow, saves, applied]);
  const world = resolved.world;
  // The Horror Director haunts the open world (not the test levels, not the scripted slice, which
  // has its own director), unless `?nocreatures`.
  const noCreatures = props.nocreatures === true;
  const directed = world !== null && !resolved.level.script && !noCreatures;
  // Director locks the story holds (a sequence, the broadcast): once none holds one, the Director
  // goes back to how the story found it (test builds start it locked).
  const [storyLocks] = useState(() => ({ holders: new Set<string>(), before: false }));
  const lockStory = useCallback(
    (who: string, on: boolean) => {
      const h = storyLocks.holders;
      if (on) {
        if (h.size === 0) storyLocks.before = director.view.locked;
        h.add(who);
        director.lock(true);
      } else if (h.delete(who) && h.size === 0) director.lock(storyLocks.before);
    },
    [director, storyLocks],
  );
  // The story's ports (P15.2–P15.3): what triggers and sequences reach.
  const sequenceRef = useRef<SequenceRunner | null>(null);
  const storyPorts = useMemo<SequencePorts>(() => {
    const pois = world?.layout.pois ?? [];
    const ground = (x: number, z: number): number => world?.terrain.height(x, z) ?? 0;
    return {
      narrative,
      playVoice: (line, { radio, at }) => {
        radioPort.current?.voice.playVoice(line, { radio, ...(at ? { position: at } : {}) });
      },
      queueScare: (id) => director.queue(id),
      callNishi: ({ voice, third, spare }) => {
        nishiPort.current?.call({
          ...(voice ? { voice: voice as 'sharda' | 'bhola' | 'jaiswal' } : {}),
          third,
          ...(spare ? { spare: true } : {}),
        });
      },
      collectTale: (id, via) => {
        if (play.inventory.getState().tales.includes(id)) return;
        inventory.addTale(id);
        events.emit('tale:collected', { taleId: id, via });
      },
      playSound: (sound, { at, gain }) =>
        events.emit('sound:requested', { asset: sound, pos: at, gain, falloff: 'voice' }),
      showHint: (actions) => {
        const seq = (play.story.getState().hint?.seq ?? 0) + 1;
        play.story.setState({ hint: { actions, seq } });
      },
      runSequence: (id, interrupt) => {
        const runner = sequenceRef.current;
        if (interrupt && runner?.running) runner.skip();
        if (!runner?.start(id)) storyLog.warn(`sequence ${id} didn't start`);
      },
      takeItem: (id, count) => {
        if (isItemId(id)) inventory.remove(id, count);
      },
      readDocument: (id) => {
        if (!isDocumentId(id)) return;
        inventory.addLetter(id);
        events.emit('document:found', { documentId: id, entityId: `story:${id}` });
      },
      setTime: (hhmm) => time.setTimeOfDay(parseHhmm(hhmm)),
      setWeather: (state, blendS) => {
        const id = parseWeatherId(state);
        if (id) weather.override(id, blendS);
        else weather.release(blendS);
      },
      spawn: (creature, at) => {
        // `?nocreatures` holds the story's spawns too (its scares already wait on a Director).
        if (noCreatures) return;
        creaturePort.current?.spawn(creature as CreatureKind, at);
      },
      despawn: (creature) => {
        const runtime = creaturePort.current;
        if (!runtime) return;
        for (const sim of [...runtime.list()]) {
          if (!creature || sim.kind === creature) runtime.despawn(sim.id, 'story');
        }
      },
      lockDirector: (on) => lockStory('sequence', on),
      setFade: (v) => screenFxRef.current?.setFade(v),
      setSlow: (scale) => {
        playerFx.storySlow = scale;
      },
      teleport: (at, yawDeg) => {
        // A climb ends with a story's move (the mast's top to the studio, P17.4).
        if (playerFx.climb) {
          playerFx.climb = null;
          events.emit('ladder:left', { at: 'story' });
        }
        placePort.current?.(at.x, at.y, at.z, yawDeg);
      },
      setChild: (on) => {
        playerFx.child = on;
      },
      setMemory: (on, fadeS, living = true, lamps = true) => {
        memory.on = on;
        memory.t = 0;
        memory.fadeS = fadeS;
        memory.living = living;
        if (!on) listenersPort.current?.setMemory(0, 0);
        if (lamps || !on) events.emit('world:memory', { on: on && lamps });
      },
      figure: (id, at, yawDeg) => {
        const figures = figuresPort.current;
        if (figures) figures.set(id, at, yawDeg);
        else storyLog.warn(`figure ${id}: no figures in this level`);
      },
      nudge: (yawRad, pitchRad) => {
        // Reduce motion: a scripted look turns the view less (P18.5).
        const k = settings.getState().accessibility.reduceMotion
          ? CAMERA_TUNING.reduceMotion.storyLookScale
          : 1;
        playerFx.jerkYawRad += yawRad * k;
        playerFx.nudgePitchRad += pitchRad * k;
      },
      view: () => pose,
      point: (target) => {
        const poi = target.poi ? pois.find((p) => p.id === target.poi) : undefined;
        if (target.poi && !poi) return null;
        const o: readonly [number, number] = poi ? poi.position : [0, 0];
        // A prefab marker (P17): its offset on world axes and its height above the POI's origin.
        const m = poi && target.marker ? prefabMarker(poi, target.marker) : null;
        if (target.marker && !m) return null;
        const y = (poi ? ground(o[0], o[1]) : 0) + (m?.[1] ?? 0) + target.at[1];
        return {
          x: o[0] + (m?.[0] ?? 0) + target.at[0],
          y,
          z: o[1] + (m?.[2] ?? 0) + target.at[2],
        };
      },
    };
  }, [
    settings,
    world,
    narrative,
    radioPort,
    director,
    nishiPort,
    play,
    inventory,
    events,
    time,
    weather,
    creaturePort,
    playerFx,
    pose,
    lockStory,
    placePort,
    memory,
    listenersPort,
    figuresPort,
    noCreatures,
  ]);
  // Scripted sequences (P15.3): any level (the sample needs only the dhaba's point to look at).
  useEffect(() => {
    const runner = createSequenceRunner(SEQUENCES, storyPorts, {
      onStart: (id) => {
        play.story.setState({ running: id });
        events.emit('sequence:started', { id });
      },
      onEnd: (id, skipped) => {
        play.story.setState({ running: null });
        events.emit('sequence:ended', { id, skipped });
      },
    });
    sequenceRef.current = runner;
    const remove = registerSequences(scheduler, { runner, story: play.story });
    return () => {
      remove();
      if (sequenceRef.current === runner) sequenceRef.current = null;
    };
  }, [scheduler, storyPorts, play, events]);
  // The chapters (P15.4): the open world's story (not the test levels or the scripted slice).
  const chapterRef = useRef<ChapterManager | null>(null);
  const storied = world !== null && !resolved.level.script;
  useEffect(() => {
    if (!storied || !world) return;
    const manager = createChapterManager({
      chapters: CHAPTERS,
      time,
      story: play.story,
      narrative,
      director,
      pose,
      events,
      pois: world.layout.pois,
      firstCard: import.meta.env.MODE !== 'test',
    });
    chapterRef.current = manager;
    const remove = registerChapters(scheduler, manager, {
      story: play.story,
      time,
      pose,
      chapters: CHAPTERS,
      place: (poi) => {
        const at = resolved.level.markers[markerName(poi)];
        if (at) placePort.current?.(at[0], at[1], at[2], (pose.yawRad * 180) / Math.PI);
      },
    });
    return () => {
      remove();
      if (chapterRef.current === manager) chapterRef.current = null;
    };
  }, [
    storied,
    world,
    time,
    play,
    narrative,
    director,
    pose,
    events,
    scheduler,
    resolved,
    placePort,
  ]);
  // The Midnight Broadcast (P15.5): every radio, the Listeners, the Other Kalaghat.
  const [other] = useState(createOtherWorld);
  // The browser's clock for the real-midnight egg (P15.9); `__DS__.realClock('00:10')` pins it.
  const [realClock] = useState<{ override: number | null }>(() => ({ override: null }));
  useEffect(
    () =>
      exposeDebug('realClock', (hhmm: string | null) => {
        realClock.override = hhmm === null ? null : hhmmToMinutes(hhmm);
      }),
    [realClock],
  );
  const [blackoutPort] = useState<{ current: ((minutes: number, s: number) => void) | null }>(
    () => ({ current: null }),
  );
  useEffect(() => {
    if (!storied) return;
    const broadcaster = createBroadcaster(BROADCASTS, {
      playLine: (line) => {
        radioPort.current?.voice.playVoice(line, { radio: true });
      },
      earsCovered: () => radioState.earsCovered,
      setOther: (v) => {
        other.target = v;
      },
      setListeners: (on) => listenersPort.current?.setActive(on),
      setLamps: (lit) => {
        if (lit) {
          events.emit('director:lights-on', { fadeS: 3 });
          return;
        }
        const area = chapterRef.current?.broadcastArea();
        events.emit('director:lights-out', {
          x: area?.x ?? pose.x,
          z: area?.z ?? pose.z,
          radiusM: OTHER_TUNING.lightsOutRadiusM,
          intervalS: 0.12,
        });
      },
      setWeather: (state) => {
        const id = state ? parseWeatherId(state) : null;
        if (id) weather.override(id, 8);
        else weather.release(8);
      },
      lockDirector: (on) => lockStory('broadcast', on),
      realMidnight: () => {
        const now = realClock.override ?? new Date().getHours() * 60 + new Date().getMinutes();
        const { from, until } = STORY_TUNING.broadcast.realMidnight;
        if (!inTimeWindow(now, hhmmToMinutes(from), hhmmToMinutes(until))) return false;
        narrative.setFlag('flag:story.real-midnight');
        return true;
      },
      radioToSignal: (khz) => {
        if (countOf(play.inventory.getState(), 'item:radio') === 0) return;
        wakeForSignal(radioState, khz, STORY_TUNING.broadcast.signalMinCharge);
      },
      nameHeard: (night) => {
        narrative.setFlag(`flag:n${night}.name-heard` as FlagKey);
        events.emit('scare:triggered', {
          scareId: 'story:own-name',
          fear: STORY_TUNING.broadcast.nameFearBpm,
          stinger: 'hit',
        });
        events.emit('broadcast:name-heard', { night });
      },
      loseTime: (minutes, s) => blackoutPort.current?.(minutes, s),
      started: (night) => events.emit('broadcast:started', { night }),
      ended: (night) => {
        narrative.setFlag(`flag:n${night}.broadcast-done` as FlagKey);
        events.emit('broadcast:ended', { night });
      },
    });
    return registerBroadcast(scheduler, {
      broadcaster,
      other,
      screen: () => screenFxRef.current,
      events,
      time,
      chapters: () => chapterRef.current,
      narrative,
      blackoutPort,
    });
  }, [
    storied,
    radioPort,
    radioState,
    other,
    listenersPort,
    events,
    pose,
    weather,
    lockStory,
    play,
    narrative,
    blackoutPort,
    scheduler,
    time,
    realClock,
  ]);
  // The riddles (P15.7): after each broadcast, on the dial.
  useEffect(() => {
    if (!storied) return;
    const riddler = createRiddler(RIDDLES, {
      playLine: (line, from) => {
        radioPort.current?.voice.playVoice(line, from ? { position: from } : { radio: true });
      },
      setFlag: (key, value) => narrative.setFlag(key as FlagKey, value),
      radio: () => ({
        carried: countOf(play.inventory.getState(), 'item:radio') > 0,
        on: radioState.on,
        freqKhz: radioState.freqKhz,
      }),
      interactHeld: () => input.held('interact'),
      tales: () => play.inventory.getState().tales.length,
      burnTale: () => {
        const tales = play.inventory.getState().tales;
        const last = tales[tales.length - 1];
        if (!last) return null;
        inventory.removeTale(last);
        const burned = Number(narrative.flag('flag:story.tales-burned') ?? 0);
        narrative.setFlag('flag:story.tales-burned', burned + 1);
        return last;
      },
      hunt: (on) => director.script(on ? 'peak' : null),
      callNishi: () => {
        nishiPort.current?.call({ voice: 'sharda', spare: true });
      },
      view: () => pose,
      die: () =>
        events.emit('player:died', { cause: 'vetala', pos: { x: pose.x, y: pose.y, z: pose.z } }),
      asked: (night) => events.emit('riddle:asked', { night }),
      answered: (night, outcome) => events.emit('riddle:answered', { night, outcome }),
    });
    // The hold's cue (P16.3): while the dial sits on a word, the prompt says Speak with its ring
    // (the riddler itself counts the hold and speaks). The registry's one override slot is the
    // protections' too: taken only while it's free.
    const cue: Interactable = {
      id: 'riddle:speak',
      kind: 'use',
      point: { x: pose.x, y: pose.y, z: pose.z },
      verb: () => 'speak',
      holdS: () => STORY_TUNING.riddle.holdS,
      available: () => true,
      hint: null,
      interact: () => {},
    };
    const removeCue = scheduler.register({
      id: 'narrative.riddle-cue',
      phase: 'update',
      // Before the interaction's focus (20).
      order: 19,
      enabled: true,
      update: () => {
        const run = riddler.running;
        const on = run !== null && run.phase === 'open' && run.word !== null;
        if (on && interactables.override === null) interactables.override = cue;
        else if (!on && interactables.override === cue) interactables.override = null;
      },
      dispose: () => {
        if (interactables.override === cue) interactables.override = null;
      },
    });
    const removeRiddles = registerRiddles(scheduler, {
      riddler,
      events,
      time,
      chapters: () => chapterRef.current,
      narrative,
    });
    return () => {
      removeRiddles();
      removeCue();
    };
  }, [
    interactables,
    storied,
    radioPort,
    narrative,
    play,
    radioState,
    input,
    inventory,
    director,
    nishiPort,
    pose,
    events,
    scheduler,
    time,
  ]);
  // The endings (P15.9): the final riddle's outcome, the Epilogue's sequence, the flow's ending.
  useEffect(() => {
    if (!storied) return;
    return registerEndings({
      events,
      narrative,
      story: play.story,
      flow,
      sequences: () => sequenceRef.current,
      storage: saveStorage,
    });
  }, [storied, events, narrative, play, flow, saveStorage]);
  // The story's triggers in the open world (P15.2).
  useEffect(() => {
    if (!world) return;
    const { placed, missing } = placeTriggers(TRIGGERS, world.layout.pois, (x, z) =>
      world.terrain.height(x, z),
    );
    if (missing.length > 0) storyLog.warn(`triggers not in this level: ${missing.join(', ')}`);
    return registerTriggers(scheduler, {
      narrative,
      pose,
      events,
      story: play.story,
      triggers: placed,
      ports: storyPorts,
    });
  }, [world, scheduler, narrative, pose, events, play, storyPorts]);
  // Sounds looping at places while the story says (P16.1): a phone ringing, an engine idling.
  useEffect(() => {
    if (!world) return;
    const loops = createSoundLoops(SOUND_LOOPS, {
      events,
      context: () => narrative.context(),
      point: (target) => storyPorts.point(target),
    });
    const remove = scheduler.register({
      id: 'narrative.loops',
      phase: 'update',
      order: 83,
      tickHz: 2,
      enabled: true,
      update: () => loops.update(),
    });
    const removeDebug = exposeDebugState('storyLoops', () => loops.on());
    return () => {
      remove();
      removeDebug();
      loops.stopAll();
    };
  }, [world, scheduler, narrative, events, storyPorts]);
  // The story's lamps and keyless doors (P17): held to the flags, so a load puts them back.
  useEffect(() => {
    if (!world) return;
    const rules = createWorldRules(
      { lamps: LAMP_RULES, doors: DOOR_OPENINGS },
      {
        events,
        context: () => narrative.context(),
        unlocked: () => play.world.getState().unlocked,
      },
    );
    const remove = scheduler.register({
      id: 'narrative.world-rules',
      phase: 'update',
      order: 84,
      tickHz: 2,
      enabled: true,
      update: () => rules.update(),
    });
    const removeDebug = exposeDebugState('worldRules', () => rules.state());
    return () => {
      remove();
      removeDebug();
    };
  }, [world, scheduler, narrative, events, play]);
  // The mast's ladder (P17.4): its foot's spot puts him on it (open on Night 5 with the power).
  useEffect(() => {
    if (!world) return;
    const t = MAST_TUNING;
    const poi = world.layout.pois.find((p) => p.id === t.poi);
    if (!poi) return;
    const fx = poi.position[0] + t.offsetM[0];
    const fz = poi.position[1] + t.offsetM[1];
    const foot = { x: fx, y: world.terrain.height(fx, fz), z: fz };
    const base = ladderPoint(t, foot, 0, { x: 0, y: 0, z: 0 });
    return interactables.add({
      id: 'mast:ladder',
      kind: 'use',
      point: { x: base.x, y: base.y + t.ladder.spotM, z: base.z },
      verb: () => 'climb',
      holdS: () => 0,
      available: () => !playerFx.climb && evalCondition(MAST_LADDER_OPEN, narrative.context()),
      hint: null,
      interact: () => {
        placePort.current?.(base.x, base.y, base.z, 180);
        playerFx.climb = {
          h: 0.05,
          topM: t.ladder.topM,
          mps: t.ladder.climbMps,
          place: (h, out) => ladderPoint(t, foot, h, out),
          top: false,
        };
        events.emit('ladder:entered', {});
      },
    });
  }, [world, interactables, playerFx, narrative, events, placePort]);
  // The station's generator (P17.4): fuel, the starting handle, cranks on the cough's beat.
  useEffect(
    () => attachGenerator({ scheduler, events, narrative, inventory }),
    [scheduler, events, narrative, inventory],
  );
  // Combination locks (P17.1): a lock's spot opens the lock overlay; the port turns its wheels.
  useEffect(() => {
    const locks = attachLocks({ events, overlay: play.overlay, narrative });
    play.ports.locks = locks.port;
    return () => {
      locks.dispose();
      if (play.ports.locks === locks.port) play.ports.locks = null;
    };
  }, [events, play, narrative]);
  // Bhola's map and the watch (P11.8): the level's places (the open world's POIs).
  useEffect(
    () =>
      registerMapAndWatch(scheduler, {
        places: mapPlaces,
        pose,
        clock: time.clock,
        input,
        map: play.map,
        watch: play.watch,
        playing: () => flow.getState().state === 'playing',
      }),
    [scheduler, mapPlaces, pose, time, input, play, flow],
  );
  // The radio item (P11.7): the level's stations, the set's audio when it's ready.
  useEffect(
    () =>
      registerRadioItem(scheduler, {
        input,
        pose,
        events,
        port: radioPort,
        stations: placeStations(STATIONS, world?.layout.pois ?? []),
        store: play.radio,
        inventory: play.inventory,
        overlay: play.overlay,
        hands,
        state: radioState,
        muffle: audio ? (amount, tc) => audio.engine.setMuffle(amount, tc) : null,
        staticSources: () => creatureStatic(creaturePort.current),
        // Ghost broadcasts on the air in their hours; heard through, a tale (P15.6).
        onAir: (station) => !station.when || evalCondition(station.when, narrative.context()),
        onHeard: (station) => {
          if (station.flag && isFlagKey(station.flag) && narrative.flag(station.flag) !== true) {
            narrative.setFlag(station.flag);
          }
          if (!station.tale || play.inventory.getState().tales.includes(station.tale)) return;
          inventory.addTale(station.tale);
          events.emit('tale:collected', { taleId: station.tale, via: 'radio' });
        },
      }),
    [
      scheduler,
      input,
      pose,
      events,
      radioPort,
      world,
      play,
      hands,
      audio,
      radioState,
      creaturePort,
      narrative,
      inventory,
    ],
  );

  // Debug: simulate a slower machine to check the fixed step and interpolation.
  // The frame rate setting (P18.5): capped at 60 by default. The debug limiter pins its own
  // (`__DS__.frameLimit(null)`: the perf tools' uncapped runs), and the setting stops applying.
  const [limiter] = useState(createFrameLimiter);
  useEffect(() => {
    let pinned = false;
    const fromSettings = (): void => {
      if (pinned) return;
      limiter.fps = settings.getState().frameRate === '60' ? SETTINGS_TUNING.frameRateCapFps : null;
    };
    fromSettings();
    const pin = (fps: number | null): void => {
      pinned = true;
      limiter.fps = fps;
    };
    const removers = [
      settings.subscribe((state, previous) => {
        if (state.frameRate !== previous.frameRate) fromSettings();
      }),
      exposeDebug('frameLimit', pin),
      registerDebugFolder('Sim', {
        frameLimit: {
          kind: 'select',
          options: FRAME_LIMITS,
          get: () => (limiter.fps === null ? 'off' : String(limiter.fps)),
          set: (value) => pin(value === 'off' ? null : Number(value)),
        },
      }),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [limiter, settings]);

  // Only `playing` simulates; loading, pause and menus freeze the world but keep rendering, and
  // so do the jhola, examine and the documents reader (P11.3b; the map doesn't).
  useEffect(() => {
    const apply = (): void => {
      scheduler.paused =
        !isSimulating(flow.getState().state) || pausesWorld(play.overlay.getState().open);
    };
    apply();
    const unsubscribe = [flow.subscribe(apply), play.overlay.subscribe(apply)];
    return () => {
      for (const u of unsubscribe) u();
      // A game ends with nothing open over it.
      closeOverlay(play.overlay);
    };
  }, [flow, scheduler, play]);
  useEffect(
    () => registerOverlayControls(scheduler, { input, overlay: play.overlay, flow }),
    [scheduler, input, play, flow],
  );

  // The Canvas `dpr` prop is the one source of the pixel ratio: R3F re-applies it on every Canvas
  // render and on display changes, so setting the renderer's ratio directly would be overwritten.
  const qualitySettings = useStore(quality, (s) => s.settings);
  // Dynamic resolution (P8.4) trims the scale on top of the tier's own.
  const [drsScale, setDrsScale] = useState(1);
  const dpr = effectivePixelRatio(useDevicePixelRatio(), qualitySettings) * drsScale;
  // The adaptive parts (P8.4) stay out of test builds and pinned tiers, so specs and perf runs
  // see the tier they asked for; `__DS__.drs.enable(true)` forces dynamic resolution on.
  const adaptive = !props.qualityPinned && import.meta.env.MODE !== 'test';
  useEffect(
    () =>
      registerDynamicResolution(scheduler, quality, {
        active: () => {
          const s = settings.getState();
          const benchmarked = s.quality !== 'auto' || s.benchmarkTier !== null;
          return (
            adaptive && s.dynamicResolution && benchmarked && flow.getState().state === 'playing'
          );
        },
        onScale: setDrsScale,
      }),
    [scheduler, quality, settings, flow, adaptive],
  );

  const [post] = useState(createGamePost);
  useEffect(() => registerPostTuning(post), [post]);
  // The fear- and radio-reactive screen (P8.2), driven by the fear system (P14.1).
  // Shared with the audio (the heartbeat and radio static follow it, P9.3).
  const [screenFx, setScreenFx] = useState<ScreenFx | null>(null);
  screenFxRef.current = screenFx;
  useEffect(() => {
    const registered = registerScreenFx(scheduler, post, {
      gentle: () => settings.getState().accessibility.photosensitivity,
    });
    setScreenFx(registered.fx);
    return () => {
      registered.dispose();
      setScreenFx(null);
    };
  }, [scheduler, post, settings]);
  const postEffects = post.effects;
  // Motion blur is the player's choice (Ultra only), and never with Reduce Motion.
  const motionBlur = useStore(settings, (s) => s.motionBlur && !s.accessibility.reduceMotion);
  const postToggles = useMemo(() => ({ motionBlur }), [motionBlur]);
  // The post pipeline's scene-pass compile, for the warm-up (P8.3). A ref, not state: a rebuilt
  // pipeline (a swapped camera) mustn't re-run the warm-up.
  const compileRef = useRef<(() => Promise<void>) | null>(null);
  const setCompile = useCallback((fn: (() => Promise<void>) | null) => {
    compileRef.current = fn;
  }, []);
  const compileScene = useCallback(() => compileRef.current?.() ?? null, []);
  const { volumetrics } = post;
  // The open world's exposure per time band (WorldAtmosphere writes it; 1 elsewhere).
  const [exposureScale] = useState(() => ({ value: 1 }));

  const gl = useCallback(
    // `unknown`: R3F's prop type uses a different `OffscreenCanvas` declaration than the DOM lib's.
    async ({ canvas }: { readonly canvas: unknown }): Promise<THREE.WebGPURenderer> => {
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error('expected an HTMLCanvasElement');
      const renderer = await createRenderer(canvas, {
        backend,
        antialias: false,
        onDeviceLost: (loss) => onDeviceLost(loss, captureForLoss()),
      });
      canvasRef.current = canvas;
      onCanvas(canvas);
      onLoadStep('renderer');
      return renderer;
    },
    [backend, onDeviceLost, onCanvas, onLoadStep, captureForLoss],
  );

  const [worldReady, setWorldReady] = useState(false);
  const onWorldReady = useCallback(() => {
    setWorldReady(true);
    onLoadStep('world');
  }, [onLoadStep]);
  // The scene isn't drawn until Warmup has compiled it asynchronously (PostRenderer `hold`).
  const [compiled, setCompiled] = useState(false);
  const onCompiled = useCallback(() => {
    setCompiled(true);
    onLoadStep('shaders');
  }, [onLoadStep]);
  const [warm, setWarm] = useState(false);
  const onWarm = useCallback(() => {
    setWarm(true);
    onLoadStep('firstFrame');
  }, [onLoadStep]);
  // The first-run benchmark (P8.4): once warm, if `auto` hasn't been settled yet.
  useEffect(() => {
    if (!warm || !adaptive) return;
    const s = settings.getState();
    if (s.quality !== 'auto' || s.benchmarkTier !== null) return;
    return registerBenchmark(scheduler, quality, (tier) =>
      settings.getState().update({ benchmarkTier: tier }),
    );
  }, [warm, adaptive, settings, scheduler, quality]);
  // Debug: run it again (at the tier now in use), whatever the setting.
  useEffect(
    () =>
      exposeDebug('benchmark', {
        run: () =>
          registerBenchmark(scheduler, quality, (tier) =>
            settings.getState().update({ benchmarkTier: tier }),
          ),
      }),
    [scheduler, quality, settings],
  );
  const onWarmupError = useCallback(
    (error: unknown) => onFatal(error, 'shader warm-up'),
    [onFatal],
  );

  // Debug: force each failure path to prove the fatal screen (P1.9 AC).
  const [crashRender, setCrashRender] = useState(false);
  useEffect(
    () =>
      exposeDebug('crash', (kind: 'render' | 'system' | 'async') => {
        if (kind === 'render') {
          setCrashRender(true);
        } else if (kind === 'system') {
          scheduler.register({
            id: 'debug.crash',
            phase: 'render',
            enabled: true,
            update: () => {
              throw new Error('debug crash (system)');
            },
          });
        } else {
          void Promise.reject(new Error('debug crash (async)'));
        }
      }),
    [scheduler],
  );

  return (
    // "percentage" = PCFShadowMap: R3F defaults to PCFSoftShadowMap, which WebGPURenderer dropped.
    // `flat` = NoToneMapping on the renderer: the post pipeline applies AgX itself.
    <Canvas gl={gl} dpr={dpr} camera={CAMERA} shadows="percentage" flat onCreated={seeEveryLayer}>
      <SchedulerContext value={scheduler}>
        <SchedulerDriver scheduler={scheduler} limiter={limiter} />
        <PostRenderer
          effects={postEffects}
          quality={quality}
          exposure={POST_EXPOSURE}
          exposureScale={exposureScale}
          hold={!compiled}
          toggles={postToggles}
          onCompiler={setCompile}
        />
        <DebugTools overlay={debug} />
        <AssetProvider>
          <LevelScene
            gentle={photosensitive}
            level={resolved.level}
            world={resolved.world}
            quality={quality}
            time={time}
            weather={weather}
            lightning={lightning}
            volumetrics={volumetrics}
            exposure={exposureScale}
            other={other}
            warm={warm}
            surfaces={surfaces}
            pose={pose}
            ground={ground}
            events={events}
            interactables={interactables}
            inventory={inventory}
            deltas={play.world}
            doorBarred={doorBarred}
            poolTarget={poolTarget}
            hideSpots={hideSpots}
            debug={debug}
            onReady={onWorldReady}
          >
            <Player
              volumetrics={volumetrics}
              input={input}
              settings={settings}
              level={resolved.level}
              surfaces={surfaces}
              events={events}
              quality={quality}
              stats={stats}
              pose={pose}
              flashlight={torch}
              ground={ground}
              debug={debug}
              hands={hands}
              hiding={hideSpots}
              placePort={placePort}
              fx={playerFx}
            />
            <Interaction registry={interactables} input={input} store={play.interaction} />
            <Mashaal events={events} inventory={inventory} wards={wards} pose={pose} />
            {storied ? <StoryFigures port={figuresPort} /> : null}
            <Protections
              registry={interactables}
              inventory={inventory}
              overlay={play.overlay}
              events={events}
              input={input}
              weather={weather}
              wards={wards}
              brandish={brandish}
              debug={debug}
            />
            <Creatures
              events={events}
              pose={pose}
              torch={torch}
              time={time}
              weather={weather}
              quality={quality}
              habits={habits}
              hideSpots={hideSpots}
              wards={wards}
              settings={settings}
              seed={seed ?? 0}
              port={creaturePort}
              roster={roster}
              mercyChaseScale={mercyChaseScale}
              spares={spares}
              wound={wound}
            />
            <FearSystem
              fear={fear}
              fx={playerFx}
              screenFx={screenFx}
              events={events}
              pose={pose}
              torch={torch}
              time={time}
              settings={settings}
              wards={wards}
              deltas={play.world}
              creatures={creaturePort}
              rand={fearRand}
            />
            <NishiSystem
              events={events}
              pose={pose}
              radio={radioPort}
              port={nishiPort}
              rand={nishiRand}
            />
            {world && (
              <Scares
                events={events}
                pose={pose}
                lightning={lightning}
                radio={radioPort}
                creatures={creaturePort}
                interactables={interactables}
                meta={play.meta}
                port={scarePort}
                rand={scareRand}
              />
            )}
            {world && (
              <Listeners
                events={events}
                pose={pose}
                wards={wards}
                quality={quality}
                weather={weather}
                place={placePlayer}
                port={listenersPort}
                debug={debug}
              />
            )}
            {directed && (
              <DirectorSystem
                director={director}
                fear={fear}
                events={events}
                pose={pose}
                torch={torch}
                time={time}
                weather={weather}
                overlay={play.overlay}
                hideSpots={hideSpots}
                creatures={creaturePort}
                scares={scarePort}
                deaths={SESSION_DEATHS}
                scareLog={SESSION_SCARES}
                rand={directorRand}
                nishi={nishiPort}
              />
            )}
            {audio && screenFx && (
              <AudioScene
                audio={audio}
                weather={weather}
                time={time}
                events={events}
                screenFx={screenFx}
                levelId={resolved.level.id}
                subtitles={subtitles}
                radioPort={radioPort}
              />
            )}
          </LevelScene>
          <ItemIcons store={play.icons} />
          <Examine play={play} events={events} />
          <Warmup
            start={worldReady}
            compile={compileScene}
            onCompiled={onCompiled}
            onWarm={onWarm}
            onError={onWarmupError}
          />
        </AssetProvider>
        {crashRender && <CrashOnRender />}
      </SchedulerContext>
    </Canvas>
  );
}

/** Where near creatures are, for the radio's warning static (GDD §7.3; a reused array). */
const staticBuffer: { x: number; z: number }[] = [];
const staticPool: { x: number; z: number }[] = [];
function creatureStatic(runtime: CreatureRuntime | null): readonly { x: number; z: number }[] {
  staticBuffer.length = 0;
  if (!runtime) return staticBuffer;
  for (const sim of runtime.list()) {
    if (sim.lod !== 'near') continue;
    const i = staticBuffer.length;
    const p = staticPool[i] ?? { x: 0, z: 0 };
    staticPool[i] = p;
    p.x = sim.mover.x;
    p.z = sim.mover.z;
    staticBuffer.push(p);
  }
  return staticBuffer;
}

/** The player's camera sees every render layer (vegetation too: engine/render/layers.ts). */
function seeEveryLayer({ camera }: { readonly camera: THREE.Camera }): void {
  camera.layers.enableAll();
}

function CrashOnRender(): null {
  throw new Error('debug crash (render)');
}
