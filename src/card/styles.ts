// The card's colors and CSS, as text for its shadow root.
//
// Every color the card draws with is a --live-* variable. Each one reads, in order:
//
//   1. an --instrument-* variable: the Instrument theme sets some of them, and any
//      theme (or card-mod) may set one to point the card at a color of its own;
//   2. a standard Home Assistant theme variable where one fits;
//   3. else the built-in value below.
//
// The frame is Home Assistant's own ha-card, so the theme paints it. What floats on the
// picture or the feed (the button, the black behind a feed, a screen's sheen) is not on
// the theme's card: it keeps one look under every theme, like the controls over any
// video, and has no Home Assistant variable to read. Those are the ON_PICTURE colors.
//
// Sizes, spacing, corners and fonts read Home Assistant's design tokens (--ha-space-*,
// --ha-font-size-*, --ha-border-radius-*, --ha-font-family-*), each with the token's
// own default behind it for a version of Home Assistant that does not have it. The
// numbers inside a drawing (the dot, the close mark, the pill's height) are its
// geometry and stay as they are.

type Palette = Record<string, string>;

/** How long the picture takes to fade out to the feed, or back in, in milliseconds. */
export const FADE_MS = 450;
/** How long a new picture takes to fade in over the old one, in milliseconds. */
export const PICTURE_FADE_MS = 600;

/** The built-in colors, used when no theme supplies one. */
export const BUILT_IN: { dark: Palette; light: Palette } = {
  dark: { card: "#10151f", line: "#1c2431", muted: "#8b96a8", ac: "#4c8dff", bad: "#f43f5e" },
  light: { card: "#ffffff", line: "#d5dbe6", muted: "#55617a", ac: "#4c8dff", bad: "#f43f5e" },
};

/** The theme variables each color reads before its built-in value. */
export const THEMED: Record<string, { instrument: string; ha: string }> = {
  card: { instrument: "card", ha: "--card-background-color" },
  line: { instrument: "line", ha: "--divider-color" },
  muted: { instrument: "muted", ha: "--secondary-text-color" },
  ac: { instrument: "ac", ha: "--primary-color" },
  bad: { instrument: "danger", ha: "--error-color" },
};

/**
 * The colors of what floats on the picture or the feed, the same in dark and light.
 * Each reads the --instrument-* variable of its own name first.
 */
export const ON_PICTURE: Palette = {
  /** The button's see-through backing. */
  scrim: "rgb(8 11 18 / 0.55)",
  /** The button's words, line and marks, on that backing. */
  "on-scrim": "#f1f5f9",
  /** Behind a feed, and behind a picture drawn on a screen. */
  screen: "#000000",
  /** The sheen across a screen. */
  glare: "#ffffff",
};

const builtIn = (palette: Palette) =>
  Object.entries(palette)
    .map(([key, value]) => `  --live-${key}: ${value};`)
    .join("\n");

const themed = (palette: Palette) =>
  Object.entries(palette)
    .map(([key, value]) => {
      const { instrument, ha } = THEMED[key];
      return `  --live-${key}: var(--instrument-${instrument}, var(${ha}, ${value}));`;
    })
    .join("\n");

const onPicture = Object.entries(ON_PICTURE)
  .map(([key, value]) => `  --live-${key}: var(--instrument-${key}, ${value});`)
  .join("\n");

/** Home Assistant's spacing token for `steps` of 4 pixels. */
const space = (steps: number) => `var(--ha-space-${steps}, ${steps * 4}px)`;

const FONT_SIZES = { s: 12 } as const;
/** Home Assistant's font size token. */
const size = (name: keyof typeof FONT_SIZES) =>
  `var(--ha-font-size-${name}, ${FONT_SIZES[name]}px)`;

const RADII = { lg: "12px", pill: "9999px", circle: "50%" } as const;
/** Home Assistant's corner token. */
const radius = (name: keyof typeof RADII) => `var(--ha-border-radius-${name}, ${RADII[name]})`;

/** The width of a hairline: a border or a divider. */
const HAIRLINE = "var(--ha-border-width-sm, 1px)";

/** A share of one of the card's colors, the rest see-through. */
const mix = (name: string, amount: number) =>
  `color-mix(in srgb, var(--live-${name}) ${amount}%, transparent)`;

const FOCUS = "outline: 2px solid var(--ha-color-focus, var(--live-ac));";

const TOKENS = `
:host {
${builtIn(BUILT_IN.dark)}
  --live-mono: var(--ha-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
}
:host([data-mode="light"]) {
${builtIn(BUILT_IN.light)}
}
:host {
${themed(BUILT_IN.dark)}
}
:host([data-mode="light"]) {
${themed(BUILT_IN.light)}
}
:host {
${onPicture}
}
`;

const CARD = `
/* card */
/* Text styles inherit into a shadow root; the card sets its own, so it starts from none. */
:host { display: block; color-scheme: dark; text-transform: none; letter-spacing: normal; font-style: normal; line-height: normal; text-align: start; }
:host([data-mode="light"]) { color-scheme: light; }
/* The stylesheet's display rules would otherwise beat the hidden attribute. */
[hidden] { display: none !important; }
/* The frame is Home Assistant's own ha-card: it draws the background, border, corners
   and shadow from the theme, as it does for the built-in cards. It clips the picture
   and the feed to its corners. */
ha-card { display: block; position: relative; box-sizing: border-box; overflow: hidden; }
/* On a page that is not Home Assistant there is no ha-card element. The frame is then
   drawn here, from the variables ha-card reads and with its defaults. */
ha-card:not(:defined) { background: var(--ha-card-background, var(--live-card)); border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--live-line)); border-radius: var(--ha-card-border-radius, ${radius("lg")}); box-shadow: var(--ha-card-box-shadow, none); -webkit-backdrop-filter: var(--ha-card-backdrop-filter, none); backdrop-filter: var(--ha-card-backdrop-filter, none); }

/* One fixed shape: the picture and the feed share it, so nothing below the card moves. */
.lc { position: relative; aspect-ratio: var(--lc-ratio, 16 / 9); overflow: hidden; isolation: isolate; }
.lc-stream, .lc-photo { position: absolute; inset: 0; }
.lc-stream { background: var(--live-screen); }
.lc-stream > * { display: block; width: 100%; height: 100%; }

/* The picture sits over the feed and fades away once the feed has a frame to show. */
.lc-photo { transition: opacity ${FADE_MS}ms ease; }
:host([data-phase="live"]) .lc-photo { opacity: 0; }
.lc-photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: var(--lc-fit, cover); transition: opacity ${PICTURE_FADE_MS}ms ease; }
.lc-photo img[data-entering] { opacity: 0; }

/* Overlays: an entity's picture warped onto four corners of the picture, such as cover
   art on a drawn TV. The stage is placed over the picture as the frame draws it; each
   overlay covers the stage, carries its mask and fades in and out. */
.lc-over { position: absolute; inset: 0; pointer-events: none; transition: opacity ${FADE_MS}ms ease; }
:host([data-phase="live"]) .lc-over { opacity: 0; }
.lc-stage { position: absolute; }
.lc-ov { position: absolute; inset: 0; opacity: 0; transition: opacity ${PICTURE_FADE_MS}ms ease; -webkit-mask-size: 100% 100%; mask-size: 100% 100%; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; }
.lc-ov[data-on] { opacity: 1; }
.lc-screen { position: absolute; left: 0; top: 0; transform-origin: 0 0; overflow: hidden; background: var(--live-screen); }
.lc-art { position: absolute; inset: 0; transition: filter 400ms ease; }
.lc-ov[data-dim] .lc-art { filter: brightness(var(--lc-ov-dim, 0.6)); }
.lc-art img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: var(--lc-ov-fit, contain); transition: opacity ${PICTURE_FADE_MS}ms ease; }
.lc-art img[data-entering] { opacity: 0; }
/* A faint sheen across the top left and a dark inner edge, so it reads as a screen. */
.lc-glare { position: absolute; inset: 0; background: linear-gradient(118deg, ${mix("glare", 16)} 0%, ${mix("glare", 5)} 34%, transparent 35%); box-shadow: inset 0 0 var(--lc-ov-edge, 8px) ${mix("screen", 55)}; }

/* The part that opens the entity: the whole picture, under the button. The outline
   shows for the keyboard only, inside the frame's edge. */
.lc-tap { position: absolute; inset: 0; z-index: 1; cursor: pointer; border-radius: calc(var(--ha-card-border-radius, ${radius("lg")}) - var(--ha-card-border-width, 1px)); -webkit-tap-highlight-color: transparent; transition: background-color 160ms ease; }
.lc-tap:focus-visible { ${FOCUS} outline-offset: -2px; }
.lc-tap:active { background: ${mix("on-scrim", 10)}; }

/* The button: a pill in the top corner. It draws 28 pixels high and takes a press on
   44, so it stays small on the picture and easy under a finger. */
.lc-btn { position: absolute; top: ${space(3)}; inset-inline-end: ${space(3)}; z-index: 2; display: inline-flex; align-items: center; gap: ${space(2)}; height: 28px; margin: 0; padding: 0 ${space(3)}; border: ${HAIRLINE} solid ${mix("on-scrim", 16)}; border-radius: ${radius("pill")}; background: var(--live-scrim); -webkit-backdrop-filter: blur(10px) saturate(1.2); backdrop-filter: blur(10px) saturate(1.2); color: var(--live-on-scrim); font-family: var(--live-mono); font-size: ${size("s")}; font-weight: 500; line-height: 1; letter-spacing: 0.14em; text-transform: uppercase; white-space: nowrap; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: border-color 160ms ease, opacity 160ms ease; }
.lc-btn::before { content: ""; position: absolute; inset: -8px; }
.lc-btn:focus-visible { ${FOCUS} outline-offset: 2px; }
.lc-btn:active { opacity: 0.7; }
.lc-btn[aria-disabled="true"] { cursor: default; color: ${mix("on-scrim", 60)}; }
.lc-btn[aria-disabled="true"]:active { opacity: 1; }
/* A pointer that can hover gets a lighter line as it arrives. A finger and the keyboard
   get the pressed and focused states above, so nothing here rests on hover alone. */
@media (hover: hover) {
  .lc-btn:hover { border-color: ${mix("on-scrim", 32)}; }
}

/* The dot: gray while the picture shows, the accent while connecting, red while live. */
.lc-dot { flex: none; width: 7px; height: 7px; border-radius: ${radius("circle")}; background: ${mix("on-scrim", 55)}; transition: background-color 200ms ease, box-shadow 200ms ease; }
:host([data-phase="connecting"]) .lc-dot { background: var(--live-ac); animation: lc-pulse 1s ease-in-out infinite; }
:host([data-phase="live"]) .lc-dot { background: var(--live-bad); box-shadow: 0 0 0 3px ${mix("bad", 30)}, 0 0 10px var(--live-bad); }
.lc-btn[data-notice] .lc-dot { background: var(--live-bad); }
@keyframes lc-pulse { 50% { opacity: 0.25; } }

/* While the feed plays, the pill also shows a close mark after a thin line. */
.lc-close { display: none; align-items: center; gap: ${space(2)}; color: ${mix("on-scrim", 75)}; }
.lc-close::before { content: ""; width: ${HAIRLINE}; height: 12px; background: ${mix("on-scrim", 22)}; }
.lc-close svg { width: 10px; height: 10px; }
:host([data-phase="live"]) .lc-close { display: inline-flex; }

/* The card's name, when there is no picture to show. */
.lc-empty { position: absolute; inset: 0; display: grid; place-items: center; padding: ${space(4)}; color: var(--live-muted); font-family: var(--live-mono); font-size: ${size("s")}; font-weight: 500; line-height: 1.4; letter-spacing: 0.14em; text-transform: uppercase; text-align: center; overflow-wrap: anywhere; }

/* The reader asked for less motion: pictures and the feed change at once. */
@media (prefers-reduced-motion: reduce) {
  .lc-photo, .lc-photo img, .lc-dot, .lc-over, .lc-ov, .lc-art, .lc-art img, .lc-tap, .lc-btn { transition: none; }
  :host([data-phase="connecting"]) .lc-dot { animation: none; }
}
`;

/** Everything the card's shadow root needs: the color variables, then the card's rules. */
export const STYLES = `${TOKENS}${CARD}`;
