import { itemDef } from '@content/items/items';
import type { ItemId } from '@content/schemas/item.schema';
import { EXAMINE_TUNING } from '@content/tuning/examine';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { useRenderer } from '@engine/render/useRenderer';
import { useAssets } from '@game/assets/AssetProvider';
import type { GameEventBus } from '@game/events';
import { setFlag } from '@game/stores/flags.store';
import type { PlayStores } from '@game/stores/play-stores';
import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { ExamineScene } from './examine-scene';
import { createExamineScene } from './examine-scene';
import type { ExamineView } from './examine-view';
import { detailInView, START_VIEW, turnView, zoomView } from './examine-view';

const examineLog = log.logger('items');
const DEG = Math.PI / 180;

export type ExamineProps = {
  readonly play: PlayStores;
  readonly events: GameEventBus;
};

/**
 * The examine view (P11.5, GDD §7.10): while the overlay shows `examine` with an item, the item
 * is drawn turned and zoomed by the UI (`play.ports.examine`) over the dimmed, paused world
 * (`render.examine`, after the post pipeline). `items.examine` (lateUpdate: it runs while the
 * world is paused) finds hidden details: in view for `dwellS` sets the detail's flag
 * (`flag:set`) and announces `examine:discovered`. Debug: `__DS__.examine.{set(yawDeg,
 * pitchDeg, zoom)}`, `__DS__.state().examine`.
 */
export function Examine({ play, events }: ExamineProps): null {
  const scheduler = useScheduler();
  const renderer = useRenderer();
  const assets = useAssets();
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  // The examine scene's camera follows the canvas's aspect.
  const aspect = height > 0 ? width / height : 1;
  const aspectRef = useRef(aspect);
  aspectRef.current = aspect;
  const sceneRef = useRef<ExamineScene | null>(null);
  useEffect(() => sceneRef.current?.setAspect(aspect), [aspect]);

  useEffect(() => {
    const T = EXAMINE_TUNING;
    const scene = createExamineScene(renderer, assets);
    scene.setAspect(aspectRef.current);
    sceneRef.current = scene;
    let view: ExamineView = START_VIEW;
    const dwell = new Map<string, number>();
    const setView = (next: ExamineView): void => {
      view = next;
      scene.setView(view);
    };
    const controls = {
      turnBy: (dYawRad: number, dPitchRad: number) =>
        setView(turnView(view, dYawRad, dPitchRad, T.maxPitchDeg * DEG)),
      zoomBy: (factor: number) => setView(zoomView(view, factor, T.zoom.min, T.zoom.max)),
      reset: () => setView(START_VIEW),
    };

    const apply = (): void => {
      const open = play.overlay.getState().open;
      const subject = open?.id === 'examine' ? (open.subject as ItemId | null) : null;
      if (subject === (scene.shown?.id ?? null)) return;
      dwell.clear();
      if (!subject) {
        scene.hide();
        play.ports.examine = null;
        play.examine.setState({ item: null, found: [] });
        return;
      }
      const def = itemDef(subject);
      const flags = play.flags.getState();
      play.examine.setState({
        item: def.id,
        found: def.details.filter((d) => flags[d.flag] !== undefined).map((d) => d.id),
      });
      view = START_VIEW;
      scene.show(def).then(
        () => {
          scene.setView(view);
          play.ports.examine = controls;
        },
        (error: unknown) => examineLog.error(`examining ${def.id} failed`, error),
      );
    };
    apply();
    const unsubscribe = play.overlay.subscribe(apply);

    const removers = [
      scheduler.register({
        id: 'items.examine',
        phase: 'lateUpdate',
        enabled: true,
        update: (ctx) => {
          const def = scene.shown;
          if (!def || def.details.length === 0) return;
          const found = play.examine.getState().found;
          for (const d of def.details) {
            if (found.includes(d.id)) continue;
            if (!detailInView(d, view, scene.frame, scene.centre)) {
              dwell.set(d.id, 0);
              continue;
            }
            const t = (dwell.get(d.id) ?? 0) + ctx.frameDtS;
            dwell.set(d.id, t);
            if (t < T.dwellS) continue;
            play.examine.setState({ found: [...play.examine.getState().found, d.id] });
            setFlag(play.flags, events, d.flag);
            events.emit('examine:discovered', { itemId: def.id, detailId: d.id });
          }
        },
      }),
      scheduler.register({
        id: 'render.examine',
        phase: 'render',
        // After the post pipeline (0), before the debug frame stats (1000).
        order: 100,
        enabled: true,
        update: () => scene.render(),
      }),
      exposeDebug('examine', {
        set: (yawDeg: number, pitchDeg: number, zoom: number) =>
          setView({ yawRad: yawDeg * DEG, pitchRad: pitchDeg * DEG, zoom }),
      }),
      exposeDebugState('examine', () => ({
        item: scene.shown?.id ?? null,
        loaded: play.ports.examine === controls,
        yawDeg: view.yawRad / DEG,
        pitchDeg: view.pitchRad / DEG,
        zoom: view.zoom,
        found: [...play.examine.getState().found],
      })),
    ];
    return () => {
      unsubscribe();
      for (const remove of removers) remove();
      if (play.ports.examine === controls) play.ports.examine = null;
      sceneRef.current = null;
      scene.dispose();
    };
  }, [play, events, scheduler, renderer, assets]);

  return null;
}
