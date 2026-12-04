// The YAML a dashboard gives the card: its shape, its defaults and its checks.
// parseConfig throws a sentence naming the option at fault; Home Assistant shows it
// on the card.

/** The card's name: its custom element tag and the start of its error messages. */
export const TAG = "instrument-live-card";

export type FitMode = "cover" | "contain";

/**
 * What a tap on the picture does: open an entity's more-info dialog, move to another
 * view, or nothing.
 */
export type TapAction =
  | { action: "more-info"; entity?: string }
  | { action: "navigate"; path: string; replace: boolean }
  | { action: "none" };

/** A tap action as written, in the shape Home Assistant's own cards use. */
export interface RawAction {
  action?: string;
  entity?: string;
  navigation_path?: string;
  navigation_replace?: boolean;
}

/** The words the card shows or reads out; each can be replaced with `labels:`. */
export interface Labels {
  /** The button while the picture shows, and while the feed plays. */
  live: string;
  /** The button while the feed starts. */
  connecting: string;
  /** The button for a moment after the feed failed to start. */
  no_signal: string;
  /** The button while the camera is unavailable. */
  offline: string;
  /** Read out for the button while the picture shows. */
  show_live: string;
  /** Read out for the button while the feed plays. */
  show_picture: string;
  /** Read out for the picture when a tap opens an entity's dialog. */
  show_details: string;
  /** Read out for the picture when a tap moves to another view. */
  open_view: string;
}

export const DEFAULT_LABELS: Labels = {
  live: "Live",
  connecting: "Connecting",
  no_signal: "No signal",
  offline: "Offline",
  show_live: "Show the live feed",
  show_picture: "Show the picture",
  show_details: "Show details",
  open_view: "Open the view",
};

/** A point on the picture, in percent of its width and height. */
export type Point = [number, number];

/** One overlay as written: an entity's picture drawn inside four corners of the picture. */
export interface RawOverlay {
  entity?: string;
  state_entity?: string;
  corners?: unknown;
  states?: unknown;
  fit?: FitMode;
  dim_states?: unknown;
  dim?: number;
  glare?: boolean;
  mask?: string;
}

/** The YAML as written. */
export interface RawConfig {
  type?: string;
  camera_entity?: string | null;
  image?: string;
  image_entity?: string;
  state_image?: Record<string, string>;
  aspect_ratio?: string | number;
  fit_mode?: FitMode;
  live_timeout?: number;
  name?: string;
  labels?: Partial<Labels>;
  overlays?: RawOverlay[];
  tap_action?: RawAction;
}

/** One overlay checked and filled in. */
export interface Overlay {
  /** The entity whose `entity_picture` is drawn, such as a media player's cover art. */
  entity: string;
  /**
   * The entity whose state `states` and `dim_states` are matched against: `entity` itself
   * unless set, such as a game console's status for its game cover.
   */
  stateEntity: string;
  /** Top-left, top-right, bottom-right, bottom-left, in percent of the picture. */
  corners: [Point, Point, Point, Point];
  /** The states of `stateEntity` in which the overlay shows. */
  states: string[];
  /** `contain` fits the whole picture inside the corners with black bars; `cover` fills them. */
  fit: FitMode;
  /** The states in which the overlay is dimmed. */
  dimStates: string[];
  /** Brightness in a dim state, from 0 (black) to 1 (as is). */
  dim: number;
  /** A faint sheen and dark inner edge, so the picture reads as a screen. */
  glare: boolean;
  /** A picture whose opaque parts mark where the overlay may show, the size of the card's picture. */
  mask?: string;
}

/** The YAML checked and filled in. */
export interface LiveConfig {
  /** Absent on a card that only shows a picture: no button, no feed. */
  camera?: string;
  image?: string;
  imageEntity?: string;
  stateImage: Record<string, string>;
  /** Width over height. */
  ratio: number;
  fit: FitMode;
  /** Seconds the feed plays before the picture comes back; 0 for no limit. */
  timeout: number;
  name?: string;
  labels: Labels;
  overlays: Overlay[];
  tap: TapAction;
}

export const FITS: FitMode[] = ["cover", "contain"];
export const TAP_ACTIONS = ["more-info", "navigate", "none"] as const;
const DEFAULT_TIMEOUT = 300;

const fail = (message: string): never => {
  throw new Error(`${TAG}: ${message}`);
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function entityId(value: unknown, what: string): string {
  if (typeof value !== "string" || !/^[^.\s]+\.[^\s]+$/.test(value)) {
    return fail(`${what} "${JSON.stringify(value)}" is not an entity id`);
  }
  return value;
}

function optionalText(value: unknown, what: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string" || typeof value === "number") return String(value);
  return fail(`${what} must be text`);
}

/**
 * Width over height from "16:9", "16x9", "4/3" or a plain number. A picture card's
 * percent form ("56%", the height as a share of the width) is read too.
 */
export function ratioOf(value: unknown): number {
  if (value === undefined || value === null) return 16 / 9;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (typeof value === "string") {
    const text = value.trim();
    const pair = /^(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)$/i.exec(text);
    if (pair && Number(pair[1]) > 0 && Number(pair[2]) > 0) {
      return Number(pair[1]) / Number(pair[2]);
    }
    const percent = /^(\d+(?:\.\d+)?)%$/.exec(text);
    if (percent && Number(percent[1]) > 0) return 100 / Number(percent[1]);
    // A plain number typed into the editor's text field arrives as text.
    if (/^\d+(?:\.\d+)?$/.test(text) && Number(text) > 0) return Number(text);
  }
  return fail('aspect_ratio must look like "16:9"');
}

function labelsOf(value: unknown): Labels {
  if (value === undefined || value === null) return { ...DEFAULT_LABELS };
  if (!isObject(value)) return fail("labels must be a list of name: text pairs");
  const labels = { ...DEFAULT_LABELS };
  for (const key of Object.keys(DEFAULT_LABELS) as (keyof Labels)[]) {
    const text = optionalText(value[key], `labels.${key}`);
    if (text !== undefined) labels[key] = text;
  }
  return labels;
}

function stateImageOf(value: unknown): Record<string, string> {
  if (value === undefined || value === null) return {};
  if (!isObject(value)) return fail("state_image must be a list of state: picture pairs");
  return Object.fromEntries(
    Object.entries(value).map(([state, url]) => {
      if (typeof url !== "string" || !url.trim()) {
        return fail(`state_image "${state}" must be a picture's address`);
      }
      return [state, url.trim()];
    }),
  );
}

function statesOf(value: unknown, what: string, fallback: string[]): string[] {
  if (value === undefined || value === null) return [...fallback];
  const list = Array.isArray(value) ? value : [value];
  return list.map((state) => {
    // Some YAML readers hand over true and false for an unquoted on and off.
    if (typeof state === "boolean") return state ? "on" : "off";
    if (typeof state !== "string" && typeof state !== "number") {
      return fail(`${what} must be a list of states`);
    }
    return String(state);
  });
}

const CORNER_ORDER = "top-left, top-right, bottom-right, bottom-left";

/**
 * Four corners that go once around a screen, in the picture's percent. The shape must
 * be convex and turn the way the order says, so the warp that maps a picture onto it is
 * well defined.
 */
function cornersOf(value: unknown, what: string): [Point, Point, Point, Point] {
  const wrong = () => fail(`${what} must be four [x, y] points in percent: ${CORNER_ORDER}`);
  if (!Array.isArray(value) || value.length !== 4) return wrong();
  const points = value.map((point) => {
    if (!Array.isArray(point) || point.length !== 2) return wrong();
    const [x, y] = point.map(Number);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return wrong();
    return [x, y] as Point;
  }) as [Point, Point, Point, Point];
  // With y pointing down, top-left → top-right → bottom-right → bottom-left turns
  // clockwise on screen: every corner's cross product is positive.
  const turnsRight = points.every((p, i) => {
    const q = points[(i + 1) % 4];
    const r = points[(i + 2) % 4];
    return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) > 0;
  });
  if (!turnsRight) {
    return fail(`${what} must go around the screen in this order: ${CORNER_ORDER}`);
  }
  return points;
}

function overlayOf(value: unknown, index: number): Overlay {
  const what = `overlays[${index}]`;
  if (!isObject(value)) return fail(`${what} must be an entity and its corners`);
  const entity = entityId(value.entity, `${what}.entity`);
  const stateEntity =
    value.state_entity === undefined || value.state_entity === null
      ? entity
      : entityId(value.state_entity, `${what}.state_entity`);
  const fit = value.fit ?? "contain";
  if (fit !== "cover" && fit !== "contain") {
    return fail(`${what}.fit must be one of ${FITS.join(", ")}`);
  }
  const dim = value.dim ?? 0.6;
  if (typeof dim !== "number" || !Number.isFinite(dim) || dim < 0 || dim > 1) {
    return fail(`${what}.dim must be a brightness from 0 to 1`);
  }
  const glare = value.glare ?? false;
  if (typeof glare !== "boolean") return fail(`${what}.glare must be true or false`);
  const mask = optionalText(value.mask, `${what}.mask`)?.trim() || undefined;
  // The mask goes into a CSS url(""), so it may not hold what would end that string.
  if (mask && /["\\\n\r]/.test(mask)) return fail(`${what}.mask is not a picture's address`);
  return compact({
    entity,
    stateEntity,
    corners: cornersOf(value.corners, `${what}.corners`),
    states: statesOf(value.states, `${what}.states`, ["playing", "paused"]),
    fit,
    dimStates: statesOf(value.dim_states, `${what}.dim_states`, ["paused"]),
    dim,
    glare,
    mask,
  });
}

function overlaysOf(value: unknown): Overlay[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return fail("overlays must be a list");
  return value.map(overlayOf);
}

/**
 * What a tap on the picture does. Left out, it opens the more-info dialog of the camera,
 * or of the image entity on a card with no camera. Keys the card does not use are left
 * alone, so a config Home Assistant's action editor wrote is accepted.
 */
function tapOf(value: unknown): TapAction {
  if (value === undefined || value === null) return { action: "more-info" };
  const action = isObject(value) ? value.action : undefined;
  if (!TAP_ACTIONS.includes(action as (typeof TAP_ACTIONS)[number])) {
    return fail(`tap_action must be { action: ${TAP_ACTIONS.join(" | ")} }`);
  }
  const raw = value as Record<string, unknown>;
  if (action === "none") return { action: "none" };
  if (action === "more-info") {
    const entity =
      raw.entity === undefined || raw.entity === null
        ? undefined
        : entityId(raw.entity, "tap_action.entity");
    return compact({ action: "more-info" as const, entity });
  }
  const path = typeof raw.navigation_path === "string" ? raw.navigation_path.trim() : "";
  if (!path) {
    return fail(
      "tap_action with action navigate needs a navigation_path, such as /lovelace/garden",
    );
  }
  const replace = raw.navigation_replace ?? false;
  if (typeof replace !== "boolean")
    return fail("tap_action's navigation_replace must be true or false");
  return { action: "navigate", path, replace };
}

/** An object without the keys that hold nothing. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/** Check and fill in a dashboard config. Throws with a message Home Assistant shows. */
export function parseConfig(raw: RawConfig | undefined): LiveConfig {
  if (!raw || typeof raw !== "object") throw new Error(`${TAG} needs a config`);
  const camera =
    raw.camera_entity === undefined || raw.camera_entity === null
      ? undefined
      : entityId(raw.camera_entity, "camera_entity");
  if (camera && !camera.startsWith("camera.")) fail("camera_entity must be a camera");

  const imageEntity =
    raw.image_entity === undefined || raw.image_entity === null
      ? undefined
      : entityId(raw.image_entity, "image_entity");
  const stateImage = stateImageOf(raw.state_image);
  if (Object.keys(stateImage).length && !imageEntity) {
    fail("state_image needs an image_entity whose state picks the picture");
  }
  const image = optionalText(raw.image, "image")?.trim() || undefined;
  if (!camera && !imageEntity && !image) {
    throw new Error(`${TAG} needs a camera_entity or a picture (image or image_entity)`);
  }

  const fit = raw.fit_mode ?? "cover";
  if (!FITS.includes(fit)) fail(`fit_mode must be one of ${FITS.join(", ")}`);

  const timeout = raw.live_timeout ?? DEFAULT_TIMEOUT;
  if (typeof timeout !== "number" || !Number.isFinite(timeout) || timeout < 0) {
    fail("live_timeout must be a number of seconds, or 0 for no limit");
  }

  return compact({
    camera,
    image,
    imageEntity,
    stateImage,
    ratio: ratioOf(raw.aspect_ratio),
    fit,
    timeout,
    name: optionalText(raw.name, "name"),
    labels: labelsOf(raw.labels),
    overlays: overlaysOf(raw.overlays),
    tap: tapOf(raw.tap_action),
  });
}
