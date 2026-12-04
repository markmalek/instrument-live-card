// Overlays: an entity's picture drawn inside four corners of the card's picture, such as
// a media player's cover art on the TV in a drawing of the room.
//
// This file is the arithmetic, kept apart from the DOM so it can be tested: where the
// picture sits in the frame, how a box is warped onto the corners, and what an overlay
// shows for an entity's state.

import type { FitMode, Overlay, Point } from "./config";
import type { HaState } from "./picture";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where a picture of `natural` size lands in a `frame`, drawn centered with
 * `object-fit: cover` (filling the frame, cropped) or `contain` (all of it, with room left).
 */
export function fittedBox(
  frame: { width: number; height: number },
  natural: { width: number; height: number },
  fit: FitMode,
): Box {
  const sx = frame.width / natural.width;
  const sy = frame.height / natural.height;
  const scale = fit === "cover" ? Math.max(sx, sy) : Math.min(sx, sy);
  const width = natural.width * scale;
  const height = natural.height * scale;
  return { x: (frame.width - width) / 2, y: (frame.height - height) / 2, width, height };
}

/** The corners, given in percent of `box`, as points in the box's pixels. */
export function cornersIn(box: { width: number; height: number }, corners: Point[]): Point[] {
  return corners.map(([x, y]) => [(x / 100) * box.width, (y / 100) * box.height]);
}

/**
 * A size close to the screen's own, the mean of its opposite sides, for the box the
 * warp starts from. Starting from the screen's own shape keeps `contain` and `cover`
 * true to it: black bars where the screen really is wider than the picture.
 */
export function screenSize(quad: Point[]): { width: number; height: number } {
  const side = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [tl, tr, br, bl] = quad;
  return {
    width: Math.max(1, (side(tl, tr) + side(bl, br)) / 2),
    height: Math.max(1, (side(tl, bl) + side(tr, br)) / 2),
  };
}

/**
 * The CSS transform that maps a `width` by `height` box, with its origin at the top left,
 * onto the four points (top-left, top-right, bottom-right, bottom-left), as `matrix3d`.
 * A projective map, so a screen seen at an angle gets the perspective right.
 */
export function warpTransform(quad: Point[], width: number, height: number): string {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = quad;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  // The unit square onto the points: X = (a u + b v + c) / (g u + h v + 1), the same for Y.
  const g = den === 0 ? 0 : (dx3 * dy2 - dx2 * dy3) / den;
  const h = den === 0 ? 0 : (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + h * x3;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + h * y3;
  // matrix3d is column-major; u and v are pixels of the box divided by its size.
  const m = [
    a / width,
    d / width,
    0,
    g / width,
    b / height,
    e / height,
    0,
    h / height,
    0,
    0,
    1,
    0,
    x0,
    y0,
    0,
    1,
  ];
  // Twelve significant digits: the perspective terms are tiny, so fixed decimals would lose them.
  return `matrix3d(${m.map((v) => Number(v.toPrecision(12))).join(", ")})`;
}

/** Where a point of the `width` by `height` box lands under `warpTransform`; for tests. */
export function warpPoint(transform: string, u: number, v: number): Point {
  const m = /matrix3d\(([^)]+)\)/.exec(transform)?.[1].split(",").map(Number) ?? [];
  const w = m[3] * u + m[7] * v + m[15];
  return [(m[0] * u + m[4] * v + m[12]) / w, (m[1] * u + m[5] * v + m[13]) / w];
}

/** What an overlay shows for its entity's state. */
export interface OverlayLook {
  /** The picture's address, or null when there is none to show. */
  picture: string | null;
  show: boolean;
  dim: boolean;
}

/**
 * The picture comes from the overlay's `entity`; whether it shows, and dimmed, from the
 * state of its `stateEntity` (the same entity unless the config names another).
 */
export function overlayLook(overlay: Overlay, states: Record<string, HaState>): OverlayLook {
  const raw = states[overlay.entity]?.attributes?.entity_picture;
  const picture = typeof raw === "string" && raw ? raw : null;
  const now = states[overlay.stateEntity]?.state;
  if (!picture || now === undefined || !overlay.states.includes(now)) {
    return { picture: null, show: false, dim: false };
  }
  return { picture, show: true, dim: overlay.dimStates.includes(now) };
}
