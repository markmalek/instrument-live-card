import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_LABELS, parseConfig, ratioOf } from "./config";

test("a camera alone gets the defaults", () => {
  const c = parseConfig({ type: "custom:instrument-live-card", camera_entity: "camera.garden" });
  assert.deepEqual(c, {
    camera: "camera.garden",
    stateImage: {},
    ratio: 16 / 9,
    fit: "cover",
    timeout: 300,
    labels: DEFAULT_LABELS,
    overlays: [],
    tap: { action: "more-info" },
  });
});

const TV: [number, number][] = [
  [55, 36],
  [68, 35.5],
  [68, 48],
  [55, 47.5],
];

test("an overlay gets its defaults: shown while playing or paused, fitted, dimmed when paused", () => {
  const c = parseConfig({
    image: "/local/room.jpg",
    overlays: [{ entity: "media_player.den_tv", corners: TV }],
  });
  assert.deepEqual(c.overlays, [
    {
      entity: "media_player.den_tv",
      stateEntity: "media_player.den_tv",
      corners: TV,
      states: ["playing", "paused"],
      fit: "contain",
      dimStates: ["paused"],
      dim: 0.6,
      glare: false,
    },
  ]);
});

test("an overlay's options are kept", () => {
  const [o] = parseConfig({
    image: "/local/room.jpg",
    overlays: [
      {
        entity: "media_player.tv",
        corners: [
          ["10", "10"],
          [90, 12],
          [88, 80],
          [12, 78],
        ],
        states: "playing",
        fit: "cover",
        dim_states: ["paused", "idle"],
        dim: 0.4,
        glare: true,
        mask: " /local/tv-mask.png ",
      },
    ],
  }).overlays;
  assert.deepEqual(o.corners[0], [10, 10]);
  assert.deepEqual(o.states, ["playing"]);
  assert.equal(o.fit, "cover");
  assert.deepEqual(o.dimStates, ["paused", "idle"]);
  assert.equal(o.dim, 0.4);
  assert.equal(o.glare, true);
  assert.equal(o.mask, "/local/tv-mask.png");
  assert.equal(o.stateEntity, "media_player.tv");
});

test("an overlay can take its state from another entity", () => {
  const [o] = parseConfig({
    image: "/local/room.jpg",
    overlays: [
      {
        entity: "image.console_game_cover",
        state_entity: "sensor.console_status",
        states: ["on"],
        corners: TV,
      },
    ],
  }).overlays;
  assert.equal(o.entity, "image.console_game_cover");
  assert.equal(o.stateEntity, "sensor.console_status");
  assert.deepEqual(o.states, ["on"]);
});

test("overlay mistakes are named", () => {
  const withOverlay = (overlay: Record<string, unknown>) => () =>
    parseConfig({ image: "/local/room.jpg", overlays: [{ corners: TV, ...overlay }] });
  assert.throws(
    () => parseConfig({ image: "/a.jpg", overlays: {} as [] }),
    /overlays must be a list/,
  );
  assert.throws(withOverlay({ entity: "tv" }), /overlays\[0\]\.entity/);
  assert.throws(
    withOverlay({ entity: "image.cover", state_entity: "status" }),
    /overlays\[0\]\.state_entity/,
  );
  assert.throws(
    withOverlay({ entity: "media_player.tv", corners: [[1, 2]] }),
    /four \[x, y\] points/,
  );
  assert.throws(
    withOverlay({
      entity: "media_player.tv",
      corners: [
        [1, 2],
        [3, "x"],
        [5, 6],
        [7, 8],
      ],
    }),
    /four \[x, y\] points/,
  );
  // Top-right and top-left swapped: the corners go around the wrong way.
  assert.throws(
    withOverlay({ entity: "media_player.tv", corners: [TV[1], TV[0], TV[2], TV[3]] }),
    /must go around the screen/,
  );
  // All four on one line: no screen at all.
  assert.throws(
    withOverlay({
      entity: "media_player.tv",
      corners: [
        [1, 1],
        [2, 2],
        [3, 3],
        [4, 4],
      ],
    }),
    /must go around the screen/,
  );
  assert.throws(withOverlay({ entity: "media_player.tv", fit: "fill" }), /overlays\[0\]\.fit/);
  assert.throws(withOverlay({ entity: "media_player.tv", dim: 2 }), /overlays\[0\]\.dim/);
  assert.throws(withOverlay({ entity: "media_player.tv", glare: "yes" }), /glare/);
  assert.throws(withOverlay({ entity: "media_player.tv", states: [{}] }), /states/);
  assert.throws(withOverlay({ entity: "media_player.tv", mask: '/a.png") ; x' }), /mask/);
});

test("a picture by state, a ratio, a fit and a timeout are kept", () => {
  const c = parseConfig({
    camera_entity: "camera.garden",
    image_entity: "sensor.garden_image",
    state_image: { day: "/local/day.jpg", night: " /local/night.jpg " },
    image: "/local/fallback.jpg",
    aspect_ratio: "4:3",
    fit_mode: "contain",
    live_timeout: 0,
    name: "Garden",
    labels: { live: "En vivo" },
  });
  assert.equal(c.imageEntity, "sensor.garden_image");
  assert.deepEqual(c.stateImage, { day: "/local/day.jpg", night: "/local/night.jpg" });
  assert.equal(c.image, "/local/fallback.jpg");
  assert.equal(c.ratio, 4 / 3);
  assert.equal(c.fit, "contain");
  assert.equal(c.timeout, 0);
  assert.equal(c.name, "Garden");
  assert.equal(c.labels.live, "En vivo");
  assert.equal(c.labels.connecting, "Connecting");
});

test("a picture needs no camera", () => {
  const byState = parseConfig({
    image_entity: "sensor.den_image",
    state_image: { day: "/local/day.jpg", night: "/local/night.jpg" },
  });
  assert.equal(byState.camera, undefined);
  assert.equal("camera" in byState, false);
  assert.equal(byState.imageEntity, "sensor.den_image");

  const fixed = parseConfig({ image: "/local/room.jpg", camera_entity: null });
  assert.equal(fixed.camera, undefined);
  assert.equal(fixed.image, "/local/room.jpg");

  assert.equal(parseConfig({ image_entity: "image.doorbell" }).camera, undefined);
});

test("ratios read in every form a dashboard writes", () => {
  assert.equal(ratioOf("16:9"), 16 / 9);
  assert.equal(ratioOf("16x9"), 16 / 9);
  assert.equal(ratioOf("4/3"), 4 / 3);
  assert.equal(ratioOf(2), 2);
  assert.equal(ratioOf("50%"), 2);
  assert.throws(() => ratioOf("wide"), /aspect_ratio/);
  assert.throws(() => ratioOf("0:9"), /aspect_ratio/);
});

test("mistakes are named", () => {
  assert.throws(() => parseConfig(undefined), /needs a config/);
  assert.throws(() => parseConfig({}), /needs a camera_entity or a picture/);
  assert.throws(() => parseConfig({ image: "  " }), /needs a camera_entity or a picture/);
  assert.throws(() => parseConfig({ name: "Garden" }), /needs a camera_entity or a picture/);
  assert.throws(() => parseConfig({ camera_entity: "garden" }), /not an entity id/);
  assert.throws(() => parseConfig({ camera_entity: "sensor.garden" }), /must be a camera/);
  assert.throws(
    () => parseConfig({ camera_entity: "camera.garden", state_image: { day: "/a.jpg" } }),
    /needs an image_entity/,
  );
  assert.throws(
    () =>
      parseConfig({
        camera_entity: "camera.garden",
        image_entity: "sensor.x",
        state_image: { day: "" },
      }),
    /state_image "day"/,
  );
  assert.throws(
    () => parseConfig({ camera_entity: "camera.garden", fit_mode: "fill" as "cover" }),
    /fit_mode/,
  );
  assert.throws(
    () => parseConfig({ camera_entity: "camera.garden", live_timeout: -1 }),
    /live_timeout/,
  );
});

test("a tap opens the entity's dialog unless the config says otherwise", () => {
  const tap = (tap_action: unknown) =>
    parseConfig({ camera_entity: "camera.garden", tap_action: tap_action as never }).tap;
  assert.deepEqual(tap(undefined), { action: "more-info" });
  assert.deepEqual(tap(null), { action: "more-info" });
  assert.deepEqual(tap({ action: "none" }), { action: "none" });
  assert.deepEqual(tap({ action: "more-info", entity: "light.garden" }), {
    action: "more-info",
    entity: "light.garden",
  });
  // Home Assistant's action editor writes keys the card does not use.
  assert.deepEqual(
    tap({ action: "navigate", navigation_path: " /lovelace/garden ", haptic: "light" }),
    {
      action: "navigate",
      path: "/lovelace/garden",
      replace: false,
    },
  );
  assert.deepEqual(
    tap({ action: "navigate", navigation_path: "/garden", navigation_replace: true }),
    { action: "navigate", path: "/garden", replace: true },
  );
});

test("a tap action the card does not perform says so", () => {
  const tap = (tap_action: unknown) => () =>
    parseConfig({ camera_entity: "camera.garden", tap_action: tap_action as never });
  assert.throws(
    tap({ action: "toggle" }),
    /tap_action must be \{ action: more-info \| navigate \| none \}/,
  );
  assert.throws(tap("more-info"), /tap_action must be/);
  assert.throws(tap({ action: "more-info", entity: "garden" }), /tap_action.entity/);
  assert.throws(tap({ action: "navigate" }), /needs a navigation_path/);
  assert.throws(
    tap({ action: "navigate", navigation_path: "/a", navigation_replace: "yes" }),
    /navigation_replace must be true or false/,
  );
});

test("the editor's text field hands the shape over as text", () => {
  assert.equal(ratioOf("1.5"), 1.5);
  assert.equal(ratioOf(" 2 "), 2);
  assert.throws(() => ratioOf("0"), /aspect_ratio/);
});

test("an unquoted on or off in a list of states is read as the state", () => {
  const [overlay] = parseConfig({
    image: "/local/room.jpg",
    overlays: [
      { entity: "image.console_game_cover", corners: TV, states: [true], dim_states: false },
    ],
  }).overlays;
  assert.deepEqual(overlay.states, ["on"]);
  assert.deepEqual(overlay.dimStates, ["off"]);
});
