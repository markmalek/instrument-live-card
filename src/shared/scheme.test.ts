import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import {
  isGlass,
  luminance,
  readThemeColors,
  type Scheme,
  SchemeWatch,
  schemeFor,
  solidOf,
  type ThemeColors,
} from "./scheme";

// Colors as a browser reports them from getComputedStyle, read on the live dashboard.
const INSTRUMENT_DARK = { text: "rgb(230, 235, 242)", background: "rgb(16, 21, 31)" };
const INSTRUMENT_LIGHT = { text: "rgb(26, 35, 51)", background: "rgb(255, 255, 255)" };
const CAULE_BLACK = { text: "rgb(229, 229, 229)", background: "rgb(12, 12, 12)" };
const CYBERPUNK = { text: "rgb(244, 70, 56)", background: "rgb(20, 12, 21)" };
const GRAPHITE_LIGHT = { text: "rgb(19, 21, 54)", background: "rgb(255, 255, 255)" };

test("luminance reads the color forms a browser computes", () => {
  assert.equal(luminance("rgb(255, 255, 255)"), 1);
  assert.equal(luminance("rgb(0, 0, 0)"), 0);
  assert.equal(luminance("rgb(255 255 255)"), 1);
  assert.equal(luminance("rgba(255, 255, 255, 0.9)"), 1);
  assert.equal(luminance("rgb(255 255 255 / 90%)"), 1);
  assert.equal(luminance("color(srgb 1 1 1)"), 1);
  assert.equal(luminance("color(srgb 0 0 0 / 0.8)"), 0);
  const gray = luminance("rgb(128, 128, 128)");
  assert.ok(gray !== null && gray > 0.2 && gray < 0.23, String(gray));
});

test("a color that is mostly see-through, or not understood, has no luminance", () => {
  // A glass theme's card is 15% gray over whatever is behind it: it says nothing.
  assert.equal(luminance("rgba(100, 100, 100, 0.15)"), null);
  assert.equal(luminance("rgba(0, 0, 0, 0)"), null);
  assert.equal(luminance("rgb(0 0 0 / 10%)"), null);
  for (const text of ["", "transparent", "red", "oklch(0.7 0.1 200)", "rgb(a, b, c)", "#fff"]) {
    assert.equal(luminance(text), null, text);
  }
});

test("a theme with its own dark and light modes gets the mode it is in", () => {
  assert.equal(schemeFor(INSTRUMENT_DARK, true), "dark");
  assert.equal(schemeFor(INSTRUMENT_LIGHT, false), "light");
});

test("a dark theme that declares no modes is dark, though Home Assistant says it is not", () => {
  assert.equal(schemeFor(CAULE_BLACK, false), "dark");
  assert.equal(schemeFor(CYBERPUNK, false), "dark");
});

test("a light theme is light, whatever Home Assistant says", () => {
  assert.equal(schemeFor(GRAPHITE_LIGHT, false), "light");
  assert.equal(schemeFor(GRAPHITE_LIGHT, true), "light");
});

test("with a see-through card, the text alone decides", () => {
  const glass = "rgba(100, 100, 100, 0.15)";
  assert.equal(schemeFor({ text: CAULE_BLACK.text, background: glass }, false), "dark");
  // Saturated red text is not bright, but it is far from the near-black of a light theme.
  assert.equal(schemeFor({ text: CYBERPUNK.text, background: glass }, false), "dark");
  assert.equal(schemeFor({ text: GRAPHITE_LIGHT.text, background: glass }, true), "light");
});

test("with no text color, the background alone decides", () => {
  assert.equal(schemeFor({ text: "", background: CAULE_BLACK.background }, false), "dark");
  assert.equal(schemeFor({ text: null, background: "rgb(250, 250, 250)" }, true), "light");
});

test("with nothing to read, Home Assistant's own answer stands, dark when it has none", () => {
  assert.equal(schemeFor({}, true), "dark");
  assert.equal(schemeFor({}, false), "light");
  assert.equal(schemeFor({}, undefined), "dark");
  assert.equal(schemeFor({ text: "oklch(0.9 0 0)", background: "transparent" }, false), "light");
  // Text and card of one color say nothing either.
  assert.equal(schemeFor({ text: "rgb(9, 9, 9)", background: "rgb(9, 9, 9)" }, true), "dark");
});

test("the card's color is the first solid one, in the order the frame is painted from", () => {
  const glass = "rgba(100, 100, 100, 0.15)";
  const none = "rgba(0, 0, 0, 0)";
  // The frame paints --ha-card-background first, so that is what decides when it is solid.
  assert.equal(solidOf(["rgb(27, 27, 27)", "rgb(255, 255, 255)", none]), "rgb(27, 27, 27)");
  // A glass card says nothing: the color behind it does.
  assert.equal(solidOf([glass, "rgb(12, 12, 12)", "rgb(0, 0, 0)"]), "rgb(12, 12, 12)");
  assert.equal(solidOf([none, none, "rgb(250, 250, 250)"]), "rgb(250, 250, 250)");
  assert.equal(solidOf([glass, none, "oklch(0.2 0 0)"]), null);
  assert.equal(solidOf([null, undefined, ""]), null);
});

test("a theme that paints its cards dark over a white default is dark", () => {
  // --ha-card-background is #1b1b1b; --card-background-color was left at white.
  const background = solidOf(["rgb(27, 27, 27)", "rgb(255, 255, 255)"]);
  assert.equal(schemeFor({ text: "rgb(229, 229, 229)", background }, false), "dark");
});

/** A watch over colors a test can change, with the scheduled second reading held back. */
function watched(initial: ThemeColors | null) {
  const state = { colors: initial, reads: 0, changes: [] as Scheme[] };
  const later: (() => void)[] = [];
  const watch = new SchemeWatch(
    () => {
      state.reads += 1;
      return state.colors;
    },
    (fn) => later.push(fn),
    (scheme) => state.changes.push(scheme),
  );
  const runLater = () => {
    for (const fn of later.splice(0)) fn();
  };
  return { state, watch, runLater, pending: () => later.length };
}

test("the colors decide, not Home Assistant's flag, and they are read once per theme", () => {
  const { state, watch, runLater } = watched(CAULE_BLACK);
  const themes = { theme: "Caule Black", darkMode: false };
  assert.equal(watch.current(themes), "dark");
  runLater();
  // `hass` is set on every state change in the house.
  for (let i = 0; i < 200; i += 1) assert.equal(watch.current(themes), "dark");
  assert.equal(state.reads, 2, "once at the change of theme and once a frame later");
  assert.deepEqual(state.changes, []);
  assert.equal(watch.background, CAULE_BLACK.background);
});

test("another theme is read again", () => {
  const { state, watch, runLater } = watched(CAULE_BLACK);
  assert.equal(watch.current({ theme: "Caule Black", darkMode: false }), "dark");
  runLater();
  state.colors = GRAPHITE_LIGHT;
  assert.equal(watch.current({ theme: "Graphite Light", darkMode: false }), "light");
  // A theme with modes changes its flag, not its name.
  state.colors = INSTRUMENT_DARK;
  assert.equal(watch.current({ theme: "Instrument", darkMode: true }), "dark");
  state.colors = INSTRUMENT_LIGHT;
  assert.equal(watch.current({ theme: "Instrument", darkMode: false }), "light");
});

test("colors that reach the page a frame after `hass` correct the mode", () => {
  // Home Assistant has named the new theme, but the page still shows the old colors.
  const { state, watch, runLater } = watched(GRAPHITE_LIGHT);
  const themes = { theme: "Caule Black", darkMode: false };
  assert.equal(watch.current(themes), "light");
  state.colors = CAULE_BLACK;
  runLater();
  assert.deepEqual(state.changes, ["dark"]);
  assert.equal(watch.current(themes), "dark");
});

test("a card that is not on the page yet uses the flag, and reads once it is", () => {
  const { state, watch, pending } = watched(null);
  const themes = { theme: "Caule Black", darkMode: false };
  assert.equal(watch.current(themes), "light");
  assert.equal(watch.current({ theme: "x", darkMode: true }), "dark");
  assert.equal(watch.current(undefined), "dark");
  assert.equal(pending(), 0, "nothing is scheduled for a card that could not be read");
  assert.equal(watch.background, null);
  state.colors = CAULE_BLACK;
  assert.equal(watch.current(themes), "dark");
});

test("after a reset the same theme is read again", () => {
  // A card can come back to the page under another view's theme, with the same name
  // in `hass`.
  const { state, watch, runLater } = watched(CAULE_BLACK);
  const themes = { theme: "Instrument", darkMode: false };
  assert.equal(watch.current(themes), "dark");
  runLater();
  state.colors = GRAPHITE_LIGHT;
  assert.equal(watch.current(themes), "dark");
  watch.reset();
  assert.equal(watch.current(themes), "light");
});

/**
 * A stand-in for the probe element and for getComputedStyle, with the two rules of CSS
 * that matter here: a variable whose value is not a color makes the declaration
 * invalid, and an invalid `color` inherits the text color while an invalid
 * `background-color` falls back to transparent.
 */
function probeUnder(t: TestContext, vars: Record<string, string>, inheritedText: string) {
  const isColor = (value: string) => /^(rgba?\(|#|transparent$)/.test(value);
  const resolve = (declared: string | undefined): string | null => {
    if (!declared) return null;
    const use = /^var\((--[\w-]+)(?:,\s*(.+))?\)$/.exec(declared);
    if (!use) return isColor(declared) ? declared : null;
    const value = vars[use[1]];
    if (value !== undefined) return isColor(value) ? value : null;
    return resolve(use[2]);
  };
  const style: { color?: string; backgroundColor?: string } = {};
  const computed = {
    get color() {
      return resolve(style.color) ?? inheritedText;
    },
    get backgroundColor() {
      const value = resolve(style.backgroundColor);
      return !value || value === "transparent" ? "rgba(0, 0, 0, 0)" : value;
    },
  };
  // There is no DOM in this test run: put the one function in for the test and take it out.
  const scope = globalThis as { getComputedStyle?: unknown };
  const before = Object.getOwnPropertyDescriptor(scope, "getComputedStyle");
  scope.getComputedStyle = () => computed;
  t.after(() => {
    if (before) Object.defineProperty(scope, "getComputedStyle", before);
    else delete scope.getComputedStyle;
  });
  return { style } as unknown as HTMLElement;
}

test("a card background that is not a color is passed over, not read as the text color", (t) => {
  // A theme may paint its cards with a gradient. Read through `color`, that value is
  // invalid and comes back as the inherited text color, which would then be taken for
  // the card's color and set on the card.
  const probe = probeUnder(
    t,
    {
      "--primary-text-color": "rgb(229, 229, 229)",
      "--ha-card-background": "linear-gradient(135deg, #1b1b1b, #2a2a2a)",
      "--card-background-color": "rgb(12, 12, 12)",
    },
    "rgb(229, 229, 229)",
  );
  const colors = readThemeColors(probe);
  assert.equal(colors.text, "rgb(229, 229, 229)");
  assert.equal(colors.background, "rgb(12, 12, 12)");
  assert.equal(schemeFor(colors, false), "dark");
});

test("with no card color that can be read there is none, and the text decides", (t) => {
  const probe = probeUnder(
    t,
    {
      "--primary-text-color": "rgb(19, 21, 54)",
      "--ha-card-background": "linear-gradient(#fff, #eee)",
      "--card-background-color": "url(paper.png)",
    },
    "rgb(19, 21, 54)",
  );
  const colors = readThemeColors(probe);
  assert.equal(colors.background, null);
  assert.equal(schemeFor(colors, true), "light");
});

test("plain theme colors are read in the order the frame is painted from", (t) => {
  const probe = probeUnder(
    t,
    {
      "--primary-text-color": "rgb(229, 229, 229)",
      "--ha-card-background": "rgba(100, 100, 100, 0.15)",
      "--card-background-color": "rgb(12, 12, 12)",
      "--primary-background-color": "rgb(0, 0, 0)",
    },
    "rgb(229, 229, 229)",
  );
  assert.deepEqual(readThemeColors(probe), {
    text: "rgb(229, 229, 229)",
    background: "rgb(12, 12, 12)",
    glass: true,
  });
});

/* ---- a see-through card ---- */

test("a card color is glass when it paints something and lets the page show through", () => {
  for (const color of [
    "rgba(0, 0, 0, 0.4)",
    "rgba(100, 100, 100, 0.15)",
    "rgb(0 0 0 / 40%)",
    "color(srgb 0 0 0 / 0.4)",
    // Mostly solid is still see-through.
    "rgba(20, 20, 20, 0.95)",
  ]) {
    assert.equal(isGlass(color), true, color);
  }
  for (const color of [
    "rgb(16, 21, 31)",
    "rgba(16, 21, 31, 1)",
    "color(srgb 0.1 0.1 0.1)",
    // Nothing painted at all: the theme set no card color, or one that is not a color.
    "rgba(0, 0, 0, 0)",
    "transparent",
    "",
    "oklch(0.2 0 0 / 0.4)",
  ]) {
    assert.equal(isGlass(color), false, color);
  }
  assert.equal(isGlass(null), false);
  assert.equal(isGlass(undefined), false);
});

test("the theme's own card decides whether it is glass, not what is behind it", (t) => {
  // Liquid Glass, as read from the live dashboard: a 40% black card over a dark page.
  const liquid = readThemeColors(
    probeUnder(
      t,
      {
        "--primary-text-color": "rgba(255, 255, 255, 0.96)",
        "--ha-card-background": "rgba(0, 0, 0, 0.4)",
        "--card-background-color": "rgb(18, 11, 25)",
      },
      "rgba(255, 255, 255, 0.96)",
    ),
  );
  assert.equal(liquid.glass, true);
  assert.equal(liquid.background, "rgb(18, 11, 25)");
  assert.equal(schemeFor(liquid, false), "dark");
});

test("a solid card, a gradient card and a theme with no card color are not glass", (t) => {
  const under = (vars: Record<string, string>) =>
    readThemeColors(probeUnder(t, vars, "rgb(229, 229, 229)")).glass;
  assert.equal(
    under({
      "--ha-card-background": "rgb(16, 21, 31)",
      "--card-background-color": "rgb(16, 21, 31)",
    }),
    false,
  );
  // A see-through page color behind a solid card is not a glass card.
  assert.equal(
    under({
      "--ha-card-background": "rgb(16, 21, 31)",
      "--card-background-color": "rgba(0, 0, 0, 0.3)",
    }),
    false,
  );
  assert.equal(under({ "--ha-card-background": "linear-gradient(#111, #222)" }), false);
  assert.equal(under({ "--card-background-color": "rgb(12, 12, 12)" }), false);
});

test("the watch says whether the card is glass, and tells the card when that changes", () => {
  const glassy = { ...CAULE_BLACK, glass: true };
  const { state, watch, runLater } = watched(CAULE_BLACK);
  const themes = { theme: "Liquid Glass", darkMode: true };
  assert.equal(watch.glass, false, "before anything is read");
  assert.equal(watch.current(themes), "dark");
  assert.equal(watch.glass, false);
  // The theme's variables reach the page a frame later: same mode, same card color
  // behind, but the card itself is now see-through.
  state.colors = glassy;
  runLater();
  assert.equal(watch.glass, true);
  assert.deepEqual(state.changes, ["dark"]);
  // And back, under another theme.
  state.colors = GRAPHITE_LIGHT;
  assert.equal(watch.current({ theme: "Graphite Light", darkMode: false }), "light");
  assert.equal(watch.glass, false);
});
