// The card on a page: what it builds, what the button and a tap do, how the feed
// starts and stops, and how an overlay follows its entity.

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { JSDOM } from "jsdom";

// The element reads these as globals, as it does in a browser.
const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
const { window } = dom;
const { document } = window;

/** Stands in for the browser's: it keeps the callback, so a test can report a resize. */
class FakeResizeObserver {
  static last?: FakeResizeObserver;
  observed = 0;
  constructor(readonly report: () => void) {
    FakeResizeObserver.last = this;
  }
  observe() {
    this.observed += 1;
  }
  disconnect() {
    this.observed = 0;
  }
}

Object.assign(globalThis, {
  window,
  document,
  HTMLElement: window.HTMLElement,
  HTMLVideoElement: window.HTMLVideoElement,
  HTMLImageElement: window.HTMLImageElement,
  customElements: window.customElements,
  // The page's own event class: Node has one too, which a page's node will not carry.
  CustomEvent: window.CustomEvent,
  // The theme's colors as a browser would compute them; a test sets them.
  getComputedStyle: (probe: HTMLElement) => ({
    color: probe.style.color ? theme.text : "",
    backgroundColor: probe.style.backgroundColor ? theme.card : "",
  }),
  requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
  ResizeObserver: FakeResizeObserver,
});

/** The colors the page's theme draws with. Empty: nothing can be read from the page. */
const theme = { text: "", card: "" };

let pageHidden = false;
Object.defineProperty(document, "hidden", { configurable: true, get: () => pageHidden });

interface State {
  state: string;
  attributes?: Record<string, unknown>;
}
type States = Record<string, State>;
interface Hass {
  states: States;
  hassUrl?: (path: string) => string;
  themes?: { darkMode?: boolean; theme?: string };
}
type Card = HTMLElement & {
  setConfig(raw: unknown): void;
  hass: Hass;
  getCardSize(): number;
  getGridOptions(): Record<string, unknown>;
};

const CAMERA: State = {
  state: "idle",
  attributes: { friendly_name: "Garden camera", entity_picture: "/api/camera_proxy/camera.garden" },
};
const STATES: States = {
  "camera.garden": CAMERA,
  "sensor.garden_image": { state: "day" },
  "media_player.den_tv": { state: "off", attributes: { entity_picture: "/api/art/one" } },
};
const PICTURES = { day: "/local/day.jpg", night: "/local/night.jpg" };
const TV = [
  [50, 30],
  [70, 30],
  [70, 50],
  [50, 50],
];

/** Let promises that are ready run. Not a timer: the tests hold the clock. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Move the clock on by `ms` in steps, letting waiting code run after each. */
async function advance(ms: number, step = 100) {
  for (let passed = 0; passed < ms; passed += step) {
    mock.timers.tick(Math.min(step, ms - passed));
    await flush();
  }
}

const cards: Card[] = [];

async function mounted(raw: Record<string, unknown>, hass: Hass = { states: STATES }) {
  await import("./element");
  const card = document.createElement("instrument-live-card") as Card;
  card.setConfig(raw);
  card.hass = hass;
  document.body.append(card);
  cards.push(card);
  return card;
}

const part = <T extends Element = HTMLElement>(card: Card, selector: string) => {
  const found = card.shadowRoot?.querySelector<T>(selector);
  assert.ok(found, `${selector} is on the card`);
  return found;
};
const button = (card: Card) => part<HTMLButtonElement>(card, ".lc-btn");
const word = (card: Card) => button(card).querySelector("span:not([class])")?.textContent;
const click = (el: Element) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
const photos = (card: Card) => [...part(card, ".lc-photo").querySelectorAll("img")];

/** What the page hears while `act` runs: the dialogs and the moves the card asked for. */
function heard(act: () => void) {
  const events: { type: string; detail: unknown }[] = [];
  const listen = (event: Event) =>
    events.push({ type: event.type, detail: (event as CustomEvent).detail });
  // On the page, not the card: the request has to leave the card's shadow root.
  document.body.addEventListener("hass-more-info", listen);
  document.body.addEventListener("hass-action", listen);
  act();
  document.body.removeEventListener("hass-more-info", listen);
  document.body.removeEventListener("hass-action", listen);
  return events;
}

/**
 * Stands in for Home Assistant's stream player. It shows a frame at once unless
 * `FakePlayer.dark` is set, as a camera that never answers.
 */
class FakePlayer extends window.HTMLElement {
  static dark = false;
  stateObj?: unknown;
  connectedCallback() {
    if (FakePlayer.dark || this.shadowRoot) return;
    const img = document.createElement("img");
    Object.defineProperty(img, "complete", { value: true });
    Object.defineProperty(img, "naturalWidth", { value: 640 });
    this.attachShadow({ mode: "open" }).append(img);
  }
}
const player = (card: Card) => card.shadowRoot?.querySelector<FakePlayer>("ha-camera-stream");

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  pageHidden = false;
  FakePlayer.dark = false;
  theme.text = "";
  theme.card = "";
});

afterEach(() => {
  for (const card of cards.splice(0)) card.remove();
  mock.timers.reset();
});

test("with no player to load, the button says so for a moment and the picture stays", async () => {
  // Home Assistant's player is not on this page yet, and nothing here can load it.
  const card = await mounted({ camera_entity: "camera.garden" });
  click(button(card));
  assert.equal(card.dataset.phase, "connecting");
  assert.equal(word(card), "Connecting");
  await flush();
  await advance(8000, 1000);
  assert.equal(card.dataset.phase, "picture");
  assert.equal(word(card), "No signal");
  assert.equal(button(card).hasAttribute("data-notice"), true);
  await advance(3000, 1000);
  assert.equal(word(card), "Live");
  assert.equal(button(card).hasAttribute("data-notice"), false);

  // Leaving while it waits for the player ends the attempt without a notice.
  click(button(card));
  await flush();
  click(button(card));
  await advance(8000, 1000);
  assert.equal(card.dataset.phase, "picture");
  assert.equal(button(card).hasAttribute("data-notice"), false);
});

test("the card is drawn inside Home Assistant's own frame", async () => {
  customElements.define("ha-camera-stream", FakePlayer);
  const card = await mounted({
    camera_entity: "camera.garden",
    image_entity: "sensor.garden_image",
    state_image: PICTURES,
    name: "Garden",
  });
  const frame = part(card, "ha-card");
  assert.ok(frame.querySelector(":scope > .lc > .lc-photo"), "the picture is inside an ha-card");
  assert.deepEqual(
    photos(card).map((img) => [img.getAttribute("src"), img.alt]),
    [["/local/day.jpg", "Garden"]],
  );
  assert.equal(card.dataset.phase, "picture");
  assert.equal(part(card, ".lc").style.getPropertyValue("--lc-ratio"), String(16 / 9));
  assert.equal(part(card, ".lc").style.getPropertyValue("--lc-fit"), "cover");
  assert.equal(word(card), "Live");
  assert.equal(button(card).getAttribute("aria-label"), "Garden: Show the live feed");
  assert.equal(button(card).getAttribute("aria-pressed"), "false");
});

test("a new state's picture fades in over the old one, and the last one asked for stays", async () => {
  const card = await mounted({ image_entity: "sensor.garden_image", state_image: PICTURES });
  photos(card)[0].dispatchEvent(new window.Event("load"));
  card.hass = { states: { ...STATES, "sensor.garden_image": { state: "night" } } };
  const [, night] = photos(card);
  assert.equal(night.getAttribute("src"), "/local/night.jpg");
  assert.equal(night.hasAttribute("data-entering"), true);
  night.dispatchEvent(new window.Event("load"));
  await advance(700);
  assert.deepEqual(
    photos(card).map((img) => img.getAttribute("src")),
    ["/local/night.jpg"],
  );
  assert.equal(night.hasAttribute("data-entering"), false);
});

test("a card with no camera has no button, and shows its name when it has no picture", async () => {
  const card = await mounted({ image_entity: "sensor.garden_image", name: "Garden" });
  assert.equal(button(card).hidden, true);
  assert.equal(photos(card).length, 0);
  const empty = part(card, ".lc-empty");
  assert.equal(empty.hidden, false);
  assert.equal(empty.textContent, "Garden");
  click(button(card));
  assert.equal(card.dataset.phase, "picture");
});

test("a path on Home Assistant gets its address, for a dashboard served from elsewhere", async () => {
  const card = await mounted(
    { camera_entity: "camera.garden" },
    { states: STATES, hassUrl: (path) => `https://home.example${path}` },
  );
  assert.equal(
    photos(card)[0].getAttribute("src"),
    "https://home.example/api/camera_proxy/camera.garden",
  );
});

test("a tap, Enter or Space on the picture asks for the camera's dialog", async () => {
  const card = await mounted({ camera_entity: "camera.garden", image: "/local/garden.jpg" });
  const tap = part(card, ".lc-tap");
  assert.equal(tap.hidden, false);
  assert.equal(tap.getAttribute("role"), "button");
  assert.equal(tap.tabIndex, 0);
  assert.equal(tap.dataset.entity, "camera.garden");
  assert.equal(tap.getAttribute("aria-label"), "Garden camera: Show details");
  const press = (key: string) => {
    const event = new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    tap.dispatchEvent(event);
    return event.defaultPrevented;
  };
  let prevented: boolean[] = [];
  const events = heard(() => {
    click(tap);
    prevented = [press("Enter"), press(" "), press("a")];
  });
  assert.deepEqual(
    events,
    Array(3).fill({ type: "hass-more-info", detail: { entityId: "camera.garden" } }),
  );
  // Space must not also scroll the page.
  assert.deepEqual(prevented, [true, true, false]);

  // The button is its own part: a press on it does not also open the dialog.
  assert.deepEqual(
    heard(() => click(button(card))),
    [],
  );
});

test("a tap opens the image entity with no camera, the entity named, or nothing", async () => {
  const byState = await mounted({ image_entity: "sensor.garden_image", state_image: PICTURES });
  assert.equal(part(byState, ".lc-tap").dataset.entity, "sensor.garden_image");
  assert.equal(part(byState, ".lc-tap").getAttribute("aria-label"), "Show details");

  const named = await mounted({
    camera_entity: "camera.garden",
    name: "Garden",
    tap_action: { action: "more-info", entity: "light.garden" },
  });
  assert.equal(part(named, ".lc-tap").getAttribute("aria-label"), "Garden: Show details");
  assert.deepEqual(
    heard(() => click(part(named, ".lc-tap"))),
    [{ type: "hass-more-info", detail: { entityId: "light.garden" } }],
  );

  // A fixed picture shows no entity, so there is nothing to open.
  const fixed = await mounted({ image: "/local/garden.jpg" });
  assert.equal(part(fixed, ".lc-tap").hidden, true);
  assert.deepEqual(
    heard(() => click(part(fixed, ".lc-tap"))),
    [],
  );

  const off = await mounted({ camera_entity: "camera.garden", tap_action: { action: "none" } });
  assert.equal(part(off, ".lc-tap").hidden, true);
  const key = new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true });
  assert.deepEqual(
    heard(() => part(off, ".lc-tap").dispatchEvent(key)),
    [],
  );
  assert.equal(key.defaultPrevented, false);

  // A config that turns the tap back on shows the part again, with its entity.
  off.setConfig({ camera_entity: "camera.garden" });
  assert.equal(part(off, ".lc-tap").hidden, false);
});

test("a tap can move to another view, which Home Assistant performs", async () => {
  const card = await mounted({
    image: "/local/den.jpg",
    name: "Den",
    tap_action: { action: "navigate", navigation_path: "/lovelace/den" },
  });
  const tap = part(card, ".lc-tap");
  assert.equal(tap.hidden, false);
  assert.equal(tap.dataset.entity, undefined);
  assert.equal(tap.getAttribute("aria-label"), "Den: Open the view");
  assert.deepEqual(
    heard(() => click(tap)),
    [
      {
        type: "hass-action",
        detail: {
          config: {
            tap_action: {
              action: "navigate",
              navigation_path: "/lovelace/den",
              navigation_replace: false,
            },
          },
          action: "tap",
        },
      },
    ],
  );
  // The part stops naming an entity when a new config gives it none.
  card.setConfig({ camera_entity: "camera.garden" });
  assert.equal(tap.dataset.entity, "camera.garden");
  card.setConfig({
    image: "/local/den.jpg",
    tap_action: { action: "navigate", navigation_path: "/a" },
  });
  assert.equal(tap.dataset.entity, undefined);
});

test("the button starts the feed under the picture and shows it once it plays", async () => {
  const card = await mounted({ camera_entity: "camera.garden", fit_mode: "contain" });
  click(button(card));
  assert.equal(card.dataset.phase, "connecting");
  await flush();
  assert.equal(card.dataset.phase, "live");
  assert.equal(word(card), "Live");
  assert.equal(button(card).getAttribute("aria-pressed"), "true");
  assert.equal(button(card).getAttribute("aria-label"), "Show the picture");
  const feed = player(card) as FakePlayer & { muted: boolean; controls: boolean; fitMode: string };
  assert.ok(feed, "Home Assistant's player is in the card");
  assert.equal(part(card, ".lc-stream").hidden, false);
  assert.deepEqual([feed.muted, feed.controls, feed.fitMode], [true, false, "contain"]);
  assert.equal(feed.stateObj, CAMERA);

  // The camera's state goes on to the player, which reads its token from it.
  const next = { ...CAMERA, attributes: { ...CAMERA.attributes, access_token: "next" } };
  const hass = { states: { ...STATES, "camera.garden": next } };
  card.hass = hass;
  assert.equal(feed.stateObj, next);
  // An older Home Assistant's player opens the stream with `hass`, so it gets that too.
  assert.equal((feed as unknown as { hass: unknown }).hass, hass);

  // A second press brings the picture back; the feed stops once the picture has faded in.
  click(button(card));
  assert.equal(card.dataset.phase, "picture");
  assert.ok(player(card), "the feed plays on under the fade");
  await advance(500);
  assert.equal(player(card), null);
  assert.equal(part(card, ".lc-stream").hidden, true);
});

test("the feed stops by itself after live_timeout, and never with 0", async () => {
  const card = await mounted({ camera_entity: "camera.garden", live_timeout: 60 });
  click(button(card));
  await flush();
  await advance(59_000, 1000);
  assert.equal(card.dataset.phase, "live");
  await advance(1000, 1000);
  assert.equal(card.dataset.phase, "picture");

  const endless = await mounted({ camera_entity: "camera.garden", live_timeout: 0 });
  click(button(endless));
  await flush();
  await advance(3_600_000, 600_000);
  assert.equal(endless.dataset.phase, "live");
});

test("a feed that never shows a frame gives up after 20 seconds", async () => {
  FakePlayer.dark = true;
  const card = await mounted({ camera_entity: "camera.garden" });
  click(button(card));
  await advance(19_000);
  assert.equal(card.dataset.phase, "connecting");
  await advance(1200);
  assert.equal(card.dataset.phase, "picture");
  assert.equal(word(card), "No signal");
  assert.equal(player(card), null);
});

test("a hidden page or a card that leaves stops the feed at once", async () => {
  const card = await mounted({ camera_entity: "camera.garden" });
  click(button(card));
  await flush();
  // The page being shown again is no reason to stop.
  document.dispatchEvent(new window.Event("visibilitychange"));
  assert.equal(card.dataset.phase, "live");
  pageHidden = true;
  document.dispatchEvent(new window.Event("visibilitychange"));
  assert.equal(card.dataset.phase, "picture");
  assert.equal(player(card), null);

  pageHidden = false;
  click(button(card));
  await flush();
  assert.equal(card.dataset.phase, "live");
  card.remove();
  assert.equal(card.dataset.phase, "picture");
  assert.equal(player(card), null);
  assert.equal(FakeResizeObserver.last?.observed, 0);
  // Back on the page, it is the picture, and it watches its size again.
  document.body.append(card);
  assert.equal(card.dataset.phase, "picture");
  assert.equal(FakeResizeObserver.last?.observed, 1);
});

test("a camera with no reading says so, in gray, and takes no press", async () => {
  const offline = { ...STATES, "camera.garden": { state: "unavailable" } };
  const card = await mounted(
    { camera_entity: "camera.garden", name: "Garden" },
    { states: offline },
  );
  assert.equal(word(card), "Offline");
  assert.equal(button(card).getAttribute("aria-disabled"), "true");
  assert.equal(button(card).getAttribute("aria-label"), "Garden: Offline");
  click(button(card));
  assert.equal(card.dataset.phase, "picture");

  // A camera that drops out while its feed plays brings the picture back.
  card.hass = { states: STATES };
  click(button(card));
  await flush();
  assert.equal(card.dataset.phase, "live");
  const { "camera.garden": _gone, ...without } = STATES;
  card.hass = { states: without };
  assert.equal(card.dataset.phase, "picture");
  assert.equal(word(card), "Offline");
});

test("a new config for another camera stops the feed of the old one", async () => {
  const card = await mounted({ camera_entity: "camera.garden" });
  click(button(card));
  await flush();
  card.setConfig({ camera_entity: "camera.gate", labels: { live: "En vivo" } });
  assert.equal(card.dataset.phase, "picture");
  assert.equal(player(card), null);
  assert.equal(word(card), "Offline");
});

/** Give the card a size and its picture one, as a browser would after loading it. */
function laidOut(card: Card, frame: [number, number], natural: [number, number]) {
  const photo = part(card, ".lc-photo");
  Object.defineProperty(photo, "clientWidth", { configurable: true, value: frame[0] });
  Object.defineProperty(photo, "clientHeight", { configurable: true, value: frame[1] });
  const img = photos(card).at(-1);
  assert.ok(img);
  Object.defineProperty(img, "naturalWidth", { configurable: true, value: natural[0] });
  Object.defineProperty(img, "naturalHeight", { configurable: true, value: natural[1] });
  img.dispatchEvent(new window.Event("load"));
}

const playing = (picture = "/api/art/one"): States => ({
  ...STATES,
  "media_player.den_tv": { state: "playing", attributes: { entity_picture: picture } },
});

test("an overlay is drawn inside its corners while its entity plays, and dims when paused", async () => {
  const card = await mounted({
    image: "/local/den.jpg",
    aspect_ratio: "4:3",
    overlays: [
      { entity: "media_player.den_tv", corners: TV, glare: true, mask: "/local/den-mask.png" },
    ],
  });
  const stage = part(card, ".lc-stage");
  const overlay = part(card, ".lc-ov");
  // No size yet: the stage waits for the picture.
  assert.equal(stage.hidden, true);
  assert.equal(overlay.hasAttribute("data-on"), false);
  assert.ok(overlay.querySelector(".lc-glare"), "the sheen is drawn");
  assert.match(overlay.style.getPropertyValue("mask-image"), /^url\("\/local\/den-mask\.png"\)$/);

  laidOut(card, [400, 300], [2000, 1500]);
  assert.equal(stage.hidden, false);
  assert.deepEqual(
    [stage.style.left, stage.style.top, stage.style.width, stage.style.height],
    ["0px", "0px", "400px", "300px"],
  );
  const screen = part(card, ".lc-screen");
  assert.deepEqual([screen.style.width, screen.style.height], ["80px", "60px"]);
  assert.match(screen.style.transform, /^matrix3d\(/);
  assert.equal(screen.style.getPropertyValue("--lc-ov-edge"), "7px");

  card.hass = { states: playing() };
  assert.equal(overlay.hasAttribute("data-on"), true);
  assert.equal(overlay.hasAttribute("data-dim"), false);
  const art = () => [...part(card, ".lc-art").querySelectorAll("img")];
  assert.deepEqual(
    art().map((img) => img.getAttribute("src")),
    ["/api/art/one"],
  );

  card.hass = {
    states: {
      ...STATES,
      "media_player.den_tv": { state: "paused", attributes: { entity_picture: "/api/art/one" } },
    },
  };
  assert.equal(overlay.hasAttribute("data-dim"), true);

  // Off: it fades out, and only then lets its picture go.
  card.hass = { states: STATES };
  assert.equal(overlay.hasAttribute("data-on"), false);
  assert.equal(art().length, 1);
  await advance(700);
  assert.equal(art().length, 0);

  // A resize lays the overlays out again.
  Object.defineProperty(part(card, ".lc-photo"), "clientWidth", { configurable: true, value: 800 });
  Object.defineProperty(part(card, ".lc-photo"), "clientHeight", {
    configurable: true,
    value: 600,
  });
  FakeResizeObserver.last?.report();
  assert.equal(stage.style.width, "800px");
});

test("an overlay that comes back before it has faded out keeps its picture", async () => {
  const card = await mounted({
    image: "/local/den.jpg",
    overlays: [{ entity: "media_player.den_tv", corners: TV }],
  });
  card.hass = { states: playing() };
  card.hass = { states: STATES };
  await advance(300);
  card.hass = { states: playing() };
  await advance(700);
  assert.equal(part(card, ".lc-art").querySelectorAll("img").length, 1);
  assert.equal(part(card, ".lc-ov").hasAttribute("data-on"), true);
  assert.equal(part(card, ".lc-ov").querySelector(".lc-glare"), null);
});

test("an overlay whose picture fails to load fades out until another is offered", async () => {
  const card = await mounted(
    { image: "/local/den.jpg", overlays: [{ entity: "media_player.den_tv", corners: TV }] },
    { states: playing(), hassUrl: (path) => `https://home.example${path}` },
  );
  const overlay = part(card, ".lc-ov");
  const art = () => part(card, ".lc-art").querySelector("img");
  assert.equal(art()?.getAttribute("src"), "https://home.example/api/art/one");
  art()?.dispatchEvent(new window.Event("error"));
  assert.equal(overlay.hasAttribute("data-on"), false);
  assert.equal(art(), null);

  // The same picture offered again stays hidden; a new one shows.
  card.hass = { states: playing(), hassUrl: (path) => `https://home.example${path}` };
  assert.equal(overlay.hasAttribute("data-on"), false);
  card.hass = { states: playing("/api/art/two") };
  assert.equal(overlay.hasAttribute("data-on"), true);
  assert.equal(art()?.getAttribute("src"), "/api/art/two");

  // Hidden by its state, a failed picture is forgotten and tried again next time.
  art()?.dispatchEvent(new window.Event("error"));
  card.hass = { states: STATES };
  card.hass = { states: playing("/api/art/two") };
  assert.equal(overlay.hasAttribute("data-on"), true);
});

test("the overlays fit a picture that is cropped, and wait while it has no size", async () => {
  const card = await mounted({
    image: "/local/den.jpg",
    fit_mode: "contain",
    overlays: [{ entity: "media_player.den_tv", corners: TV }],
  });
  // A wide frame around a 4:3 picture: room is left at the sides.
  laidOut(card, [800, 300], [2000, 1500]);
  const stage = part(card, ".lc-stage");
  assert.deepEqual([stage.style.left, stage.style.width], ["200px", "400px"]);
  // A new config makes the overlays again, on the same stage.
  card.setConfig({ image: "/local/den.jpg", overlays: [] });
  assert.equal(stage.children.length, 0);
});

test("dark or light follows the theme's own colors, and its flag when they cannot be read", async () => {
  const card = await mounted(
    { camera_entity: "camera.garden" },
    { states: STATES, themes: { theme: "day", darkMode: false } },
  );
  assert.equal(card.dataset.mode, "light");
  card.hass = { states: STATES, themes: { theme: "night", darkMode: true } };
  assert.equal(card.dataset.mode, "dark");

  // A theme that declares no dark mode and draws light text on a dark card is dark.
  theme.text = "rgb(230, 235, 242)";
  theme.card = "rgb(16, 21, 31)";
  card.hass = { states: STATES, themes: { theme: "one palette", darkMode: false } };
  assert.equal(card.dataset.mode, "dark");

  // The theme's variables can reach the page a moment after its name: read again.
  theme.text = "rgb(11, 18, 32)";
  theme.card = "rgb(255, 255, 255)";
  await advance(10, 10);
  assert.equal(card.dataset.mode, "light");
});

interface CardClass {
  getStubConfig(hass: { states: States }): Record<string, unknown>;
  getConfigForm(): { schema: unknown[] };
}

test("the views and the card picker get what they ask for", async () => {
  const card = await mounted({ camera_entity: "camera.garden" });
  // A 16:9 picture in a masonry column is about five rows of 50 pixels.
  assert.equal(card.getCardSize(), 5);
  card.setConfig({ image: "/local/den.jpg", aspect_ratio: "1:1" });
  assert.equal(card.getCardSize(), 9);
  // Every width is a multiple of three columns.
  assert.deepEqual(card.getGridOptions(), { columns: 12, rows: "auto", min_columns: 6 });

  const listed = (window as unknown as { customCards: Record<string, unknown>[] }).customCards;
  const entry = listed.find((item) => item.type === "instrument-live-card");
  assert.equal(entry?.name, "Instrument Live");
  assert.equal(entry?.preview, true);
  assert.equal(entry?.documentationURL, "https://github.com/markmalek/instrument-live-card");

  const cardClass = customElements.get("instrument-live-card") as unknown as CardClass;
  assert.deepEqual(cardClass.getStubConfig({ states: STATES }), { camera_entity: "camera.garden" });
  const { "camera.garden": _camera, ...noCamera } = STATES;
  assert.deepEqual(cardClass.getStubConfig({ states: noCamera }), {
    image_entity: "media_player.den_tv",
  });
  assert.deepEqual(cardClass.getStubConfig({ states: {} }), { camera_entity: "camera.example" });
  assert.ok(cardClass.getConfigForm().schema.length > 0);
});

test("a card that is not on the page, or has no config yet, waits", async () => {
  await import("./element");
  const card = document.createElement("instrument-live-card") as Card;
  card.hass = { states: STATES };
  assert.equal(card.getCardSize(), 5);
  document.body.append(card);
  cards.push(card);
  assert.equal(part(card, ".lc-photo").children.length, 0);
  card.setConfig({ camera_entity: "camera.garden" });
  assert.equal(photos(card).length, 1);
});
