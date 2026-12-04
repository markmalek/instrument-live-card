import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConfig } from "./config";
import { cameraOnline, pictureFor } from "./picture";

const camera = {
  state: "recording",
  attributes: { entity_picture: "/api/camera_proxy/camera.garden?token=t" },
};

test("the image entity's state picks the picture", () => {
  const config = parseConfig({
    camera_entity: "camera.garden",
    image_entity: "sensor.garden_image",
    state_image: { day: "/local/day.jpg", night: "/local/night.jpg" },
    image: "/local/any.jpg",
  });
  const states = { "camera.garden": camera, "sensor.garden_image": { state: "night" } };
  assert.equal(pictureFor(config, states), "/local/night.jpg");
});

test("a state with no picture falls to the entity's own, then the fixed image", () => {
  const config = parseConfig({
    camera_entity: "camera.garden",
    image_entity: "image.garden",
    state_image: { day: "/local/day.jpg" },
    image: "/local/any.jpg",
  });
  const own = {
    state: "2026-01-15",
    attributes: { entity_picture: "/api/image_proxy/image.garden" },
  };
  assert.equal(pictureFor(config, { "image.garden": own }), "/api/image_proxy/image.garden");
  assert.equal(pictureFor(config, { "image.garden": { state: "dusk" } }), "/local/any.jpg");
});

test("with no picture set, the camera's still shows; with none at all, null", () => {
  const config = parseConfig({ camera_entity: "camera.garden" });
  assert.equal(pictureFor(config, { "camera.garden": camera }), camera.attributes.entity_picture);
  assert.equal(pictureFor(config, {}), null);
});

test("with no camera, the picture comes from the entity or the fixed image", () => {
  const byState = parseConfig({
    image_entity: "sensor.room_image",
    state_image: { day: "/local/day.jpg", night: "/local/night.jpg" },
  });
  assert.equal(pictureFor(byState, { "sensor.room_image": { state: "day" } }), "/local/day.jpg");
  assert.equal(pictureFor(byState, { "sensor.room_image": { state: "dusk" } }), null);
  assert.equal(pictureFor(byState, {}), null);

  const fixed = parseConfig({ image: "/local/room.jpg" });
  assert.equal(pictureFor(fixed, { "camera.garden": camera }), "/local/room.jpg");
});

test("an unavailable or missing camera is offline", () => {
  assert.equal(cameraOnline(camera), true);
  assert.equal(cameraOnline({ state: "idle" }), true);
  assert.equal(cameraOnline({ state: "unavailable" }), false);
  assert.equal(cameraOnline({ state: "unknown" }), false);
  assert.equal(cameraOnline(undefined), false);
});
