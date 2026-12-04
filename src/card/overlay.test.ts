import assert from "node:assert/strict";
import { test } from "node:test";
import type { Overlay, Point } from "./config";
import { cornersIn, fittedBox, overlayLook, screenSize, warpPoint, warpTransform } from "./overlay";

const close = (actual: number, expected: number, what: string) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${what}: ${actual} is not ${expected}`);

test("a picture fitted into a frame: cover fills and crops, contain leaves room", () => {
  const frame = { width: 400, height: 300 };
  assert.deepEqual(fittedBox(frame, { width: 2000, height: 1500 }, "cover"), {
    x: 0,
    y: 0,
    width: 400,
    height: 300,
  });
  // A 16:9 picture in a 4:3 frame: 533 px wide, centered, so a third of 200 hangs off each side.
  const cover = fittedBox(frame, { width: 1600, height: 900 }, "cover");
  close(cover.x, -200 / 3, "x");
  close(cover.width, 1600 / 3, "width");
  assert.equal(cover.y, 0);
  assert.equal(cover.height, 300);
  assert.deepEqual(fittedBox(frame, { width: 1600, height: 900 }, "contain"), {
    x: 0,
    y: 37.5,
    width: 400,
    height: 225,
  });
});

test("corners in percent become pixels of the box", () => {
  assert.deepEqual(
    cornersIn({ width: 200, height: 100 }, [
      [10, 20],
      [50, 50],
    ]),
    [
      [20, 20],
      [100, 50],
    ],
  );
});

test("the warp sends the box's corners onto the four points, for a TV seen at an angle", () => {
  const quad: Point[] = [
    [1093, 544],
    [1361, 537],
    [1361, 720],
    [1093, 712],
  ];
  const { width, height } = screenSize(quad);
  // The mean of the top and bottom edges, and of the left and right ones.
  close(width, (Math.hypot(268, 7) + Math.hypot(268, 8)) / 2, "width");
  close(height, (Math.hypot(0, 168) + Math.hypot(0, 183)) / 2, "height");
  const transform = warpTransform(quad, width, height);
  const corners: Point[] = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ];
  corners.forEach(([u, v], i) => {
    const [x, y] = warpPoint(transform, u, v);
    close(x, quad[i][0], `corner ${i} x`);
    close(y, quad[i][1], `corner ${i} y`);
  });
});

test("a screen seen face on warps by a plain move and scale", () => {
  const quad: Point[] = [
    [10, 20],
    [110, 20],
    [110, 70],
    [10, 70],
  ];
  const transform = warpTransform(quad, 100, 50);
  assert.equal(transform, "matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 0, 1)");
});

const TV: Overlay = {
  entity: "media_player.tv",
  stateEntity: "media_player.tv",
  corners: [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  states: ["playing", "paused"],
  fit: "contain",
  dimStates: ["paused"],
  dim: 0.6,
  glare: true,
};

test("an overlay shows its entity's picture in the chosen states, dimmed in the dim ones", () => {
  const art = { entity_picture: "/api/media_player_proxy/media_player.tv?token=a" };
  assert.deepEqual(overlayLook(TV, { "media_player.tv": { state: "playing", attributes: art } }), {
    picture: art.entity_picture,
    show: true,
    dim: false,
  });
  assert.deepEqual(overlayLook(TV, { "media_player.tv": { state: "paused", attributes: art } }), {
    picture: art.entity_picture,
    show: true,
    dim: true,
  });
});

test("an overlay hides when off, without a picture, or with no entity", () => {
  const hidden = { picture: null, show: false, dim: false };
  assert.deepEqual(
    overlayLook(TV, {
      "media_player.tv": { state: "off", attributes: { entity_picture: "/a.jpg" } },
    }),
    hidden,
  );
  assert.deepEqual(
    overlayLook(TV, { "media_player.tv": { state: "playing", attributes: {} } }),
    hidden,
  );
  assert.deepEqual(
    overlayLook(TV, {
      "media_player.tv": { state: "playing", attributes: { entity_picture: "" } },
    }),
    hidden,
  );
  assert.deepEqual(overlayLook(TV, {}), hidden);
});

test("an overlay can take its state from another entity: a game cover shown while the console is on", () => {
  const gameCover: Overlay = {
    ...TV,
    entity: "image.console_game_cover",
    stateEntity: "sensor.console_status",
    states: ["on"],
  };
  const cover = {
    state: "2026-01-15T09:30:00+00:00",
    attributes: { entity_picture: "/api/image_proxy/image.console_game_cover?token=a" },
  };
  assert.deepEqual(
    overlayLook(gameCover, {
      "image.console_game_cover": cover,
      "sensor.console_status": { state: "on" },
    }),
    {
      picture: cover.attributes.entity_picture,
      show: true,
      dim: false,
    },
  );
  const hidden = { picture: null, show: false, dim: false };
  assert.deepEqual(
    overlayLook(gameCover, {
      "image.console_game_cover": cover,
      "sensor.console_status": { state: "rest" },
    }),
    hidden,
  );
  assert.deepEqual(overlayLook(gameCover, { "image.console_game_cover": cover }), hidden);
});
