import assert from "node:assert/strict";
import { test } from "node:test";
import { BUILT_IN, ON_PICTURE, STYLES, THEMED } from "./styles";

const rules = STYLES.split("/* card */")[1];

test("every color is a variable that reads the theme first", () => {
  assert.deepEqual(Object.keys(BUILT_IN.dark).sort(), Object.keys(BUILT_IN.light).sort());
  assert.deepEqual(Object.keys(THEMED).sort(), Object.keys(BUILT_IN.dark).sort());
  assert.match(
    STYLES,
    /--live-muted: var\(--instrument-muted, var\(--secondary-text-color, #8b96a8\)\);/,
  );
  assert.match(STYLES, /--live-bad: var\(--instrument-danger, var\(--error-color, #f43f5e\)\);/);
  for (const key of [...Object.keys(BUILT_IN.dark), ...Object.keys(ON_PICTURE)]) {
    assert.ok(rules.includes(`var(--live-${key})`), `--live-${key} is used`);
  }
});

test("what floats on the picture has one look, which a theme can still set", () => {
  // Not the theme's card colors: the button sits on a picture or a feed.
  assert.match(STYLES, /--live-scrim: var\(--instrument-scrim, rgb\(8 11 18 \/ 0\.55\)\);/);
  assert.match(STYLES, /--live-on-scrim: var\(--instrument-on-scrim, #f1f5f9\);/);
  assert.match(STYLES, /--live-screen: var\(--instrument-screen, #000000\);/);
  assert.match(rules, /\.lc-btn \{[^}]*background: var\(--live-scrim\);/);
  assert.match(rules, /\.lc-btn \{[^}]*color: var\(--live-on-scrim\);/);
});

test("the card's own rules use no raw color", () => {
  assert.ok(rules, "the card rules follow a /* card */ marker");
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(rules), false);
  assert.equal(/\brgba?\(/.test(rules), false);
  assert.equal(/(?<![-\w])(black|white)(?![-\w])/.test(rules), false);
});

test("the frame is Home Assistant's ha-card, with a stand-in where there is none", () => {
  const inner = rules.match(/\.lc \{[^}]*\}/)?.[0] ?? "";
  for (const property of ["background", "border", "box-shadow"]) {
    assert.equal(new RegExp(`[ ;]${property}:`).test(inner), false, `.lc sets no ${property}`);
  }
  // The frame clips the picture and the feed to its corners.
  assert.match(rules, /ha-card \{[^}]*overflow: hidden;/);
  assert.match(rules, /ha-card:not\(:defined\) \{[^}]*background: var\(--ha-card-background,/);
});

test("sizes, spacing, corners and fonts read Home Assistant's tokens", () => {
  assert.match(rules, /\.lc-btn \{[^}]*top: var\(--ha-space-3, 12px\);/);
  assert.match(rules, /\.lc-btn \{[^}]*font-size: var\(--ha-font-size-s, 12px\);/);
  assert.match(rules, /\.lc-btn \{[^}]*border-radius: var\(--ha-border-radius-pill, 9999px\);/);
  assert.match(STYLES, /--live-mono: var\(--ha-font-family-code, /);
  assert.equal(/font-size: [\d.]+px/.test(rules), false);
  assert.equal(/font: /.test(rules), false);
});

test("the button and the picture can be reached by key and by finger", () => {
  assert.match(rules, /\.lc-btn:focus-visible \{[^}]*outline: 2px solid/);
  assert.match(rules, /\.lc-tap:focus-visible \{[^}]*outline: 2px solid/);
  // The pill draws 28 pixels high; its press area reaches 8 more each way, to 44.
  assert.match(rules, /\.lc-btn \{[^}]*height: 28px;/);
  assert.match(rules, /\.lc-btn::before \{[^}]*inset: -8px;/);
});

test("a part with a hover rule also has a pressed and a focused one", () => {
  const hovered = [...rules.matchAll(/([.\w-]+):hover/g)].map((match) => match[1]);
  assert.deepEqual(hovered, [".lc-btn"]);
  for (const part of hovered) {
    assert.ok(rules.includes(`${part}:active`), `${part} has a pressed state`);
    assert.ok(rules.includes(`${part}:focus-visible`), `${part} has a focused state`);
  }
  // The hover rule does not stick on a touch screen after a tap, and only decorates.
  const outside = rules.replace(/@media \(hover: hover\) \{[^}]*\{[^}]*\}\s*\}/g, "");
  assert.equal(outside.includes(":hover"), false);
  assert.match(rules, /\.lc-btn:hover \{ border-color: [^;]+; \}/);
});

test("less motion is honored", () => {
  assert.match(rules, /@media \(prefers-reduced-motion: reduce\) \{[^@]*transition: none;/);
  assert.match(rules, /@media \(prefers-reduced-motion: reduce\) \{[^@]*animation: none;/);
});
