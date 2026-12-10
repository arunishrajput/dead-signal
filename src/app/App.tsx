import { ENDINGS } from '@content/narrative/endings';
import { en } from '@content/strings/en';
import type { SaveSlotId } from '@content/tuning/save';
import type { Flags } from '@engine/core/flags';
import { log } from '@engine/core/log';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { DeviceLoss } from '@engine/render/renderer';
import type { SaveFile, SaveStorage } from '@engine/save/types';
import type { LoadStep } from '@game/loading';
import { pendingStep } from '@game/loading';
import { createGameSaveManager } from '@game/save/game-saves';
import type { FlowAction } from '@game/stores/flow';
import { isInGame } from '@game/stores/flow';
import type { FlowStore } from '@game/stores/flow.store';
import type { PlayStores } from '@game/stores/play-stores';
import type { PlayerStatsStore } from '@game/stores/player-stats.store';
import type { SettingsPatch, SettingsStore } from '@game/stores/settings.store';
import type { SubtitlesStore } from '@game/stores/subtitles.store';
import { ChapterCard } from '@ui/chapter/ChapterCard';
import { DebugHud } from '@ui/debug/DebugHud';
import { DocumentReader } from '@ui/documents/DocumentReader';
import { ExaminePanel } from '@ui/examine/ExaminePanel';
import { InteractionPrompt } from '@ui/hud/InteractionPrompt';
import { KeyHint } from '@ui/hud/KeyHint';
import { RadioDial } from '@ui/hud/RadioDial';
import { Watch } from '@ui/hud/Watch';
import { Jhola } from '@ui/jhola/Jhola';
import { Journal } from '@ui/journal/Journal';
import { CombinationLock } from '@ui/lock/CombinationLock';
import { BholaMap } from '@ui/map/BholaMap';
import { useReduceMotion } from '@ui/menu/use-reduce-motion';
import { ShrineSave } from '@ui/shrine/ShrineSave';
import { Subtitles } from '@ui/subtitles/Subtitles';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { FatalStore } from './fatal';
import { installPauseControls, requestPointerLock } from './pause-controls';
import { BootScreen } from './screens/BootScreen';
import { CreditsScreen } from './screens/CreditsScreen';
import { DeadScreen } from './screens/DeadScreen';
import { DeviceLostScreen } from './screens/DeviceLostScreen';
import { EndingScreen } from './screens/EndingScreen';
import { LoadingScreen } from './screens/LoadingScreen';
import { PauseScreen } from './screens/PauseScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TitleScreen } from './screens/TitleScreen';
import { UnsupportedScreen } from './screens/UnsupportedScreen';
import type { UpdateHandle } from './service-worker';
import { installServiceWorker, watchServiceWorker } from './service-worker';
import { useRenderSetup } from './useRenderSetup';

/** ARCHITECTURE §5.2: after a device loss, recreate the renderer this many times, then give up. */
const MAX_RENDERER_RECREATES = 1;

const renderLog = log.logger('render');
const saveLog = log.logger('save');

type GameModule = typeof import('@game/GameRoot');

export type AppProps = {
  readonly flags: Flags;
  readonly settings: SettingsStore;
  readonly flow: FlowStore;
  readonly stats: PlayerStatsStore;
  readonly subtitles: SubtitlesStore;
  readonly play: PlayStores;
  readonly fatal: FatalStore;
  /** Where saves live (IndexedDB, P12.2). */
  readonly saveStorage: SaveStorage;
};

const CODE_ONLY: ReadonlySet<LoadStep> = new Set<LoadStep>(['code']);
const NO_STEPS: ReadonlySet<LoadStep> = new Set<LoadStep>();

/** The shell: flow-driven screens over the lazily loaded game scene (ARCHITECTURE §5.1, §11). */
export function App(props: AppProps): ReactElement {
  const { flags, settings, flow, stats, subtitles, play, fatal, saveStorage } = props;
  const setup = useRenderSetup(flags, settings);
  const flowSnapshot = useStore(flow);
  const inGame = isInGame(flowSnapshot);
  const overlayOpen = useStore(play.overlay, (s) => s.open !== null);
  const [game, setGame] = useState<GameModule | null>(null);
  const [loaded, setLoaded] = useState<ReadonlySet<LoadStep>>(() => new Set());
  const [deviceLost, setDeviceLost] = useState(false);
  // Bumping the generation remounts GameRoot, which creates a fresh renderer.
  const [rendererGeneration, setRendererGeneration] = useState(0);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const losses = useRef(0);

  const report = useCallback(
    (error: unknown, source: string) => fatal.getState().report(error, source),
    [fatal],
  );
  const markLoaded = useCallback((step: LoadStep) => {
    // A User Timing mark per step: `pnpm perf:load` reads where a load's seconds go (P18.3).
    performance.mark(`load:${step}`);
    setLoaded((prev) => (prev.has(step) ? prev : new Set([...prev, step])));
  }, []);
  const onCanvas = useCallback((element: HTMLCanvasElement) => {
    canvas.current = element;
  }, []);

  useEffect(() => exposeDebugState('flow', () => flow.getState().state), [flow]);
  // Tests flip settings (Reduce Motion, controls) through this; the update path is the real one.
  useEffect(
    () =>
      exposeDebug('settings', {
        get: () => settings.getState(),
        update: (patch: SettingsPatch) => settings.getState().update(patch),
      }),
    [settings],
  );
  useEffect(
    () =>
      installPauseControls(
        flow,
        () => canvas.current,
        play.overlay,
        () => settings.getState().rawMouse,
      ),
    [flow, play, settings],
  );

  // ?debug HUD: count its commits, to check it re-renders at the store's ≤10 Hz (P2.8).
  const hudCommits = useRef(0);
  const onHudCommit = useCallback(() => {
    hudCommits.current += 1;
  }, []);
  useEffect(() => exposeDebugState('hud', () => ({ commits: hudCommits.current })), []);

  // The game chunk (three, R3F, Rapier) downloads only when a game starts (PRD §6.2 budget).
  useEffect(() => {
    if (!inGame || game) return;
    let cancelled = false;
    performance.mark('load:start');
    import('@game/GameRoot').then(
      (module) => {
        if (cancelled) return;
        setGame(module);
        markLoaded('code');
      },
      (error: unknown) => report(error, 'loading the game'),
    );
    return () => {
      cancelled = true;
    };
  }, [inGame, game, markLoaded, report]);

  // A new session (a load, a retry) mounts a fresh game scene: its loading starts over, but the
  // game chunk is already here.
  const session = flowSnapshot.session;
  const sessionId = session?.id ?? 0;
  // The session's save, read before its scene mounts (the scene applies it, P12.3). A save that
  // can't be read was quarantined by the read: back to the title.
  const [saves] = useState(() =>
    createGameSaveManager(saveStorage, { gameVersion: __APP_VERSION__ }),
  );
  const [restore, setRestore] = useState<{ session: number; file: SaveFile | null } | null>(null);
  // Why the last load went back to the title, for the title screen to say once.
  const [notice, setNotice] = useState<string | null>(null);
  // P19.4: the offline cache. A new version an earlier visit's worker found is offered on the
  // title; the worker itself is (re)registered once play has begun, never during a first load.
  const [update, setUpdate] = useState<UpdateHandle | null>(null);
  useEffect(() => watchServiceWorker(setUpdate), []);
  const dismissUpdate = useCallback(() => setUpdate(null), []);
  const installedWorker = useRef(false);
  const playing = flowSnapshot.state === 'playing';
  useEffect(() => {
    if (!playing || installedWorker.current) return;
    installedWorker.current = true;
    installServiceWorker(setUpdate);
  }, [playing]);
  useEffect(() => {
    if (!session) return;
    if (session.source.kind === 'new') {
      setRestore({ session: session.id, file: null });
      return;
    }
    let cancelled = false;
    const { slot } = session.source;
    void saves.read(slot).then((result) => {
      if (cancelled) return;
      if (result.kind === 'file') {
        setRestore({ session: session.id, file: result.file });
        return;
      }
      saveLog.warn(
        `slot ${slot}: ${result.kind === 'empty' ? 'empty' : `damaged (${result.reason})`}`,
      );
      setNotice(result.kind === 'empty' ? en.saves.empty : en.saves.damaged);
      flow.getState().send('loadFailed');
    });
    return () => {
      cancelled = true;
    };
  }, [session, saves, flow]);
  const onLoadFailed = useCallback(
    (reason: string) => {
      saveLog.warn(`the save could not be loaded: ${reason}`);
      setNotice(en.saves.damaged);
      flow.getState().send('loadFailed');
    },
    [flow],
  );
  // Tests drive the flow's payload actions (a load) through this; the menus come in P12.4–P12.7.
  useEffect(
    () => exposeDebug('flowSend', (action: FlowAction) => flow.getState().send(action)),
    [flow],
  );
  // The session the load steps belong to: a new session's first render must not show the last
  // one's finished steps (P15.10: "Click to begin" flashed on a load from the title after a game).
  const [loadedSession, setLoadedSession] = useState(0);
  useEffect(() => {
    if (sessionId === 0) return;
    setLoaded((prev) => (prev.has('code') ? new Set<LoadStep>(['code']) : new Set<LoadStep>()));
    setLoadedSession(sessionId);
  }, [sessionId]);
  const steps: ReadonlySet<LoadStep> =
    loadedSession === sessionId || sessionId === 0
      ? loaded
      : loaded.has('code')
        ? CODE_ONLY
        : NO_STEPS;

  const loadedAll = pendingStep(steps) === null;
  useEffect(() => (loadedAll ? exposeDebug('ready', true) : undefined), [loadedAll]);

  const toTitle = useCallback(() => flow.getState().send('bootComplete'), [flow]);
  const retry = useCallback(() => flow.getState().send('retry'), [flow]);
  const quitToTitle = useCallback(() => flow.getState().send('quitToTitle'), [flow]);
  const openSettings = useCallback(() => flow.getState().send('openSettings'), [flow]);
  const loadSlot = useCallback(
    (slot: SaveSlotId) => flow.getState().send({ type: 'loadGame', slot }),
    [flow],
  );
  // The setting or the system's preference.
  const reduceMotion = useReduceMotion(settings);
  const closeSettings = useCallback(() => flow.getState().send('closeSettings'), [flow]);
  const creditsDone = useCallback(() => {
    flow.getState().send('creditsComplete');
    // The ending's credits are over: the title's own credits don't carry its sting.
    play.story.setState({ ending: null });
  }, [flow, play]);
  const endingDone = useCallback(() => flow.getState().send('endingComplete'), [flow]);
  const postCredits = useStore(play.story, (s) =>
    s.ending && ENDINGS[s.ending].postCredits ? en.story.postCredits : null,
  );
  const dismissNotice = useCallback(() => setNotice(null), []);
  // Clicks are user gestures, which pointer lock requires.
  const begin = useCallback(() => {
    requestPointerLock(canvas.current, settings.getState().rawMouse);
    flow.getState().send('loadComplete');
  }, [flow, settings]);
  const resume = useCallback(() => {
    requestPointerLock(canvas.current, settings.getState().rawMouse);
    flow.getState().send('resume');
  }, [flow, settings]);

  const onDeviceLost = useCallback((loss: DeviceLoss, snapshot: SaveFile | null) => {
    losses.current += 1;
    renderLog.warn(`${loss.api} device lost (${losses.current}): ${loss.message}`);
    if (losses.current > MAX_RENDERER_RECREATES) {
      setDeviceLost(true);
      return;
    }
    // The recreated scene goes on from the moment of the loss, not the session's save (P18.6).
    if (snapshot) setRestore((r) => (r ? { ...r, file: snapshot } : r));
    setRendererGeneration((g) => g + 1);
  }, []);

  if (deviceLost) return <DeviceLostScreen />;
  if (setup.kind === 'unsupported') return <UnsupportedScreen missing={setup.missing} />;

  const Game = game?.GameRoot;
  const state = flowSnapshot.state;
  return (
    <>
      {Game && setup.kind === 'ready' && inGame && restore?.session === sessionId && (
        <Game
          key={`${sessionId}:${rendererGeneration}`}
          backend={setup.backend}
          quality={setup.quality}
          flow={flow}
          settings={settings}
          stats={stats}
          subtitles={subtitles}
          play={play}
          level={flags.level}
          spawn={flags.spawn}
          seed={flags.seed}
          time={flags.time}
          weather={flags.weather}
          debug={flags.debug}
          nocreatures={flags.nocreatures}
          qualityPinned={flags.quality !== undefined}
          onCanvas={onCanvas}
          onLoadStep={markLoaded}
          onDeviceLost={onDeviceLost}
          onFatal={report}
          saveStorage={saveStorage}
          restore={restore.file}
          onLoadFailed={onLoadFailed}
        />
      )}
      {state === 'boot' && (
        <BootScreen ready={setup.kind === 'ready'} settings={settings} onContinue={toTitle} />
      )}
      {state === 'title' && (
        <TitleScreen
          flow={flow}
          saves={saves}
          settings={settings}
          notice={notice}
          onDismissNotice={dismissNotice}
          update={update}
          onDismissUpdate={dismissUpdate}
        />
      )}
      {state === 'settings' && (
        <SettingsScreen
          settings={settings}
          inGame={flowSnapshot.settingsReturn === 'paused'}
          onClose={closeSettings}
        />
      )}
      {state === 'ending' && (
        <EndingScreen play={play} onDone={endingDone} reduceMotion={reduceMotion} />
      )}
      {state === 'credits' && (
        <CreditsScreen onDone={creditsDone} reduceMotion={reduceMotion} postCredits={postCredits} />
      )}
      {state === 'loading' && (
        <LoadingScreen done={steps} onBegin={begin} reduceMotion={reduceMotion} />
      )}
      {state === 'playing' && !overlayOpen && (
        <InteractionPrompt interaction={play.interaction} settings={settings} />
      )}
      {state === 'playing' && !overlayOpen && <KeyHint play={play} settings={settings} />}
      {state === 'playing' && !overlayOpen && <RadioDial radio={play.radio} />}
      {state === 'playing' && !overlayOpen && <Watch watch={play.watch} />}
      {state === 'playing' && <BholaMap play={play} />}
      {state === 'playing' && <Jhola play={play} settings={settings} />}
      {state === 'playing' && <Journal play={play} settings={settings} />}
      {state === 'playing' && <DocumentReader play={play} settings={settings} />}
      {state === 'playing' && <ExaminePanel play={play} />}
      {state === 'playing' && <ShrineSave play={play} settings={settings} />}
      {state === 'playing' && <CombinationLock play={play} settings={settings} />}
      {(state === 'playing' || state === 'paused') && <ChapterCard play={play} />}
      {state === 'playing' && <Subtitles subtitles={subtitles} settings={settings} />}
      {state === 'paused' && (
        <PauseScreen
          onResume={resume}
          onSettings={openSettings}
          onLoad={loadSlot}
          onQuit={quitToTitle}
          saves={saves}
          reduceMotion={reduceMotion}
          meta={play.meta}
        />
      )}
      {state === 'dead' && (
        <DeadScreen
          onRetry={retry}
          onLoad={loadSlot}
          onQuit={quitToTitle}
          saves={saves}
          reduceMotion={reduceMotion}
        />
      )}
      {flags.debug && (state === 'playing' || state === 'paused') && (
        <DebugHud stats={stats} onCommit={onHudCommit} />
      )}
    </>
  );
}
