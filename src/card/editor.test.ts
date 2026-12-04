import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConfig, type RawConfig } from "./config";
import { configForm, SCHEMA } from "./editor";

/** Every field in the form, through its sections and rows. */
function fields(schema: Record<string, unknown>[]): Record<string, unknown>[] {
  return schema.flatMap((item) =>
    Array.isArray(item.schema) ? fields(item.schema as Record<string, unknown>[]) : [item],
  );
}

const form = configForm();

test("the form has a labelled field for each option", () => {
  const names = fields(SCHEMA).map((item) => item.name);
  for (const name of [
    "camera_entity",
    "name",
    "image",
    "image_entity",
    "state_image",
    "aspect_ratio",
    "fit_mode",
    "live_timeout",
    "overlays",
    "tap_action",
  ]) {
    assert.ok(names.includes(name), `${name} is in the form`);
  }
  for (const item of fields(SCHEMA)) {
    const asked = item as { name: string; label?: string; helper?: string };
    assert.ok(form.computeLabel(asked), `${asked.name} has a label`);
    assert.equal(form.computeHelper(asked), asked.helper);
  }
});

test("the words are a group of their own, one field for each", () => {
  const labels = SCHEMA.find((item) => item.name === "labels");
  assert.equal(labels?.type, "expandable");
  const names = fields(labels?.schema as Record<string, unknown>[]).map((item) => item.name);
  assert.deepEqual(names.sort(), Object.keys(parseConfig({ image: "/a.jpg" }).labels).sort());
});

test("the camera's field offers cameras only, and a tap offers what the card performs", () => {
  const byName = Object.fromEntries(fields(SCHEMA).map((item) => [item.name, item.selector]));
  assert.deepEqual(byName.camera_entity, { entity: { filter: { domain: "camera" } } });
  assert.deepEqual(byName.tap_action, {
    ui_action: { actions: ["more-info", "navigate", "none"], default_action: "more-info" },
  });
});

test("an overlay has a field for each of its options", () => {
  const overlays = fields(SCHEMA).find((item) => item.name === "overlays");
  const selector = overlays?.selector as { object: { multiple: boolean; fields: object } };
  assert.equal(selector.object.multiple, true);
  assert.deepEqual(Object.keys(selector.object.fields), [
    "entity",
    "corners",
    "state_entity",
    "states",
    "fit",
    "dim_states",
    "dim",
    "glare",
    "mask",
  ]);
});

test("the form shows every config the card accepts, and an empty group of words", () => {
  const shown: RawConfig[] = [
    { camera_entity: "camera.garden" },
    { image: "/local/room.jpg", labels: {}, state_image: undefined },
    {
      image_entity: "sensor.den_image",
      state_image: { day: "/local/day.jpg" },
      overlays: [
        {
          entity: "media_player.den_tv",
          corners: [
            [10, 10],
            [90, 10],
            [90, 90],
            [10, 90],
          ],
        },
      ],
    },
  ];
  for (const config of shown) {
    assert.doesNotThrow(() => form.assertConfig(config));
    assert.doesNotThrow(() => parseConfig(config));
  }
});

test("the form turns itself off for a config it cannot show", () => {
  const cannot = (config: unknown) => () => form.assertConfig(config as RawConfig);
  assert.throws(cannot({ image: "/a.jpg", overlays: {} }), /The form cannot show overlays/);
  assert.throws(cannot({ image: "/a.jpg", overlays: ["media_player.den_tv"] }), /overlays/);
  assert.throws(cannot({ image: "/a.jpg", labels: "Live" }), /The form cannot show labels/);
  assert.throws(cannot({ image: "/a.jpg", state_image: ["/a.jpg"] }), /state_image/);
});
