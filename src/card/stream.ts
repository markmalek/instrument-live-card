// The live feed: Home Assistant's own stream player, and how the card knows it plays.
//
// The card does not open a stream itself. Home Assistant's `ha-camera-stream` element
// picks WebRTC or HLS for the camera, signs the requests and plays the video, as on the
// built-in picture cards. A newer Home Assistant's player takes its connection from the
// page through context; an older one (2026.5) reads it from a `hass` property, so the
// card sets that too.

const PLAYER = "ha-camera-stream";
/** How long to wait for Home Assistant to load its player, in milliseconds. */
const LOAD_WAIT = 8000;
/** How often to look for a first frame, in milliseconds. */
const LOOK_EVERY = 100;

/** The properties of Home Assistant's player this card sets. */
export interface StreamPlayer extends HTMLElement {
  hass?: unknown;
  stateObj?: unknown;
  muted?: boolean;
  controls?: boolean;
  fitMode?: string;
}

interface CardHelpers {
  createCardElement(config: Record<string, unknown>): HTMLElement;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Home Assistant loads its player with the first card that needs it. On a view with no
 * camera card it is not loaded yet: making a live picture card (never shown) loads it.
 * True once the player can be made.
 */
export async function loadPlayer(camera: string): Promise<boolean> {
  if (customElements.get(PLAYER)) return true;
  const w = window as Window & { loadCardHelpers?: () => Promise<CardHelpers> };
  try {
    const helpers = await w.loadCardHelpers?.();
    helpers?.createCardElement({ type: "picture-entity", entity: camera, camera_view: "live" });
  } catch {
    // The wait below says whether the player came anyway.
  }
  await Promise.race([customElements.whenDefined(PLAYER), wait(LOAD_WAIT)]);
  return !!customElements.get(PLAYER);
}

export function makePlayer(): StreamPlayer {
  return document.createElement(PLAYER) as StreamPlayer;
}

/** Every element under `root`, through the shadow roots the player draws into. */
function* deep(root: ParentNode): Generator<Element> {
  for (const el of root.querySelectorAll("*")) {
    yield el;
    if (el.shadowRoot) yield* deep(el.shadowRoot);
  }
}

/**
 * True once the player shows a moving picture: a video that has a frame and has begun
 * to play, or a motion JPEG image that has loaded.
 */
export function hasFrame(player: Element): boolean {
  for (const el of deep(player.shadowRoot ?? player)) {
    if (el instanceof HTMLVideoElement && el.readyState >= 2 && el.currentTime > 0) return true;
    if (el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0) return true;
  }
  return false;
}

/**
 * Resolves true when the player has a frame to show, or false after `timeout` ms or
 * once `signal` aborts. The player starts HLS and WebRTC side by side and swaps to the
 * faster one, so the card looks for a playing frame rather than trusting its events.
 */
export async function firstFrame(
  player: Element,
  timeout: number,
  signal: AbortSignal,
): Promise<boolean> {
  const end = Date.now() + timeout;
  while (!signal.aborted && Date.now() < end) {
    if (hasFrame(player)) return true;
    await wait(LOOK_EVERY);
  }
  return false;
}
