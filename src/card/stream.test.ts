// The feed's player: how it is loaded on a view that has none yet, and how the card
// knows a moving picture is showing.

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>");
const { window } = dom;
const { document } = window;
Object.assign(globalThis, {
  window,
  document,
  HTMLElement: window.HTMLElement,
  HTMLVideoElement: window.HTMLVideoElement,
  HTMLImageElement: window.HTMLImageElement,
  customElements: window.customElements,
});

const { firstFrame, hasFrame, loadPlayer, makePlayer } = await import("./stream");

/** Let promises that are ready run. Not a timer: the tests hold the clock. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

type Helpers = { createCardElement(config: Record<string, unknown>): unknown };
const page = window as unknown as { loadCardHelpers?: () => Promise<Helpers> };

beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
afterEach(() => {
  mock.timers.reset();
  page.loadCardHelpers = undefined;
  document.body.replaceChildren();
});

test("a view with no camera card yet has no player, and the card says so after a wait", async () => {
  // The helpers failing is not the end: the wait says whether the player came anyway.
  page.loadCardHelpers = () => Promise.reject(new Error("no helpers"));
  const loaded = loadPlayer("camera.garden");
  await flush();
  mock.timers.tick(8000);
  assert.equal(await loaded, false);
});

test("making one of Home Assistant's live picture cards loads its player", async () => {
  const made: Record<string, unknown>[] = [];
  page.loadCardHelpers = async () => ({
    createCardElement(config) {
      made.push(config);
      customElements.define("ha-camera-stream", class extends window.HTMLElement {});
    },
  });
  assert.equal(await loadPlayer("camera.garden"), true);
  assert.deepEqual(made, [
    { type: "picture-entity", entity: "camera.garden", camera_view: "live" },
  ]);
  // Once it is on the page, nothing more is loaded.
  page.loadCardHelpers = () => Promise.reject(new Error("not asked again"));
  assert.equal(await loadPlayer("camera.garden"), true);
  assert.equal(makePlayer().localName, "ha-camera-stream");
});

/** A video as the player holds one, deep inside its own shadow roots. */
function playerWith(inner: Element) {
  const player = document.createElement("div");
  const web = document.createElement("div");
  web.attachShadow({ mode: "open" }).append(inner);
  player.attachShadow({ mode: "open" }).append(web);
  document.body.append(player);
  return player;
}

test("a video counts once it has a frame and has begun to play", () => {
  const video = document.createElement("video");
  const player = playerWith(video);
  assert.equal(hasFrame(player), false);
  Object.defineProperty(video, "readyState", { configurable: true, value: 2 });
  assert.equal(hasFrame(player), false);
  Object.defineProperty(video, "currentTime", { configurable: true, value: 0.2 });
  assert.equal(hasFrame(player), true);
});

test("a motion JPEG counts once its image has loaded", () => {
  const img = document.createElement("img");
  // A player that draws straight into itself, with no shadow root.
  const player = document.createElement("div");
  player.append(img);
  assert.equal(hasFrame(player), false);
  Object.defineProperty(img, "complete", { configurable: true, value: true });
  Object.defineProperty(img, "naturalWidth", { configurable: true, value: 640 });
  assert.equal(hasFrame(player), true);
});

test("the wait for a first frame ends when one shows, when time is up, or when told to stop", async () => {
  const video = document.createElement("video");
  const player = playerWith(video);
  const never = new AbortController();

  const shows = firstFrame(player, 20_000, never.signal);
  mock.timers.tick(100);
  Object.defineProperty(video, "readyState", { configurable: true, value: 4 });
  Object.defineProperty(video, "currentTime", { configurable: true, value: 1 });
  await flush();
  mock.timers.tick(100);
  assert.equal(await shows, true);

  const blank = playerWith(document.createElement("video"));
  const late = firstFrame(blank, 300, never.signal);
  for (let i = 0; i < 4; i++) {
    mock.timers.tick(100);
    await flush();
  }
  assert.equal(await late, false);

  const stop = new AbortController();
  const stopped = firstFrame(blank, 20_000, stop.signal);
  stop.abort();
  mock.timers.tick(100);
  assert.equal(await stopped, false);
});
