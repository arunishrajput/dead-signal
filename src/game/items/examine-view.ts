import type { ItemDetail } from '@content/schemas/item.schema';
import { Euler, Vector3 } from 'three/webgpu';

/** How the examined item is turned and how close it is (1 = framed whole). */
export type ExamineView = {
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly zoom: number;
};

/** A first look: a little from above and to the side. */
export const START_VIEW: ExamineView = { yawRad: -0.5, pitchRad: 0.55, zoom: 1 };

export function turnView(
  v: ExamineView,
  dYawRad: number,
  dPitchRad: number,
  maxPitchRad: number,
): ExamineView {
  const pitch = Math.max(-maxPitchRad, Math.min(maxPitchRad, v.pitchRad + dPitchRad));
  return { ...v, yawRad: v.yawRad + dYawRad, pitchRad: pitch };
}

export function zoomView(v: ExamineView, factor: number, min: number, max: number): ExamineView {
  return { ...v, zoom: Math.max(min, Math.min(max, v.zoom * factor)) };
}

/** The camera's distance that frames a bounding sphere of `radiusM` to `fill` of the view. */
export function frameDistance(radiusM: number, fovRad: number, fill: number): number {
  return radiusM / (Math.tan(fovRad / 2) * fill);
}

const _e = new Euler();
const _p = new Vector3();
const _n = new Vector3();
const _toEye = new Vector3();

/**
 * Is a hidden detail found from this view (P11.5)? The item is turned by (pitch about the
 * camera's x) × (yaw about y) about its centre; the camera looks down −z from `distanceM / zoom`.
 * Found when zoomed in to the detail's `minZoom`, its normal faces the eye within `withinDeg`, and
 * its point sits in the middle half of the view. `centre` is the model-space point the item turns
 * about (the detail's `at` is model space).
 */
export function detailInView(
  detail: ItemDetail,
  view: ExamineView,
  frame: { readonly distanceM: number; readonly fovRad: number },
  centre: { readonly x: number; readonly y: number; readonly z: number },
): boolean {
  if (view.zoom < detail.minZoom) return false;
  _e.set(view.pitchRad, view.yawRad, 0, 'XYZ');
  _p.set(detail.at[0] - centre.x, detail.at[1] - centre.y, detail.at[2] - centre.z).applyEuler(_e);
  _n.set(detail.normal[0], detail.normal[1], detail.normal[2]).normalize().applyEuler(_e);
  const eyeZ = frame.distanceM / view.zoom;
  _toEye.set(-_p.x, -_p.y, eyeZ - _p.z);
  const depth = _toEye.z;
  if (depth <= 0) return false;
  _toEye.normalize();
  if (_n.dot(_toEye) < Math.cos((detail.withinDeg * Math.PI) / 180)) return false;
  const half = Math.tan(frame.fovRad / 2) * depth * 0.5;
  return Math.abs(_p.x) <= half && Math.abs(_p.y) <= half;
}
