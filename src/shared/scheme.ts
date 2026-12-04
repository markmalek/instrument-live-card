// Whether the theme in use is dark or light, judged from what it draws.
//
// Home Assistant's `hass.themes.darkMode` is true only for a theme that declares its
// own dark mode. Most community themes are one fixed palette, dark or light, and for
// all of them it is false. The colors on the page are the better witness: text
// lighter than the card it sits on means a dark theme.

export type Scheme = "dark" | "light";

/** The theme's colors as the browser computes them: "rgb(230, 235, 242)". */
export interface ThemeColors {
  text?: string | null;
  background?: string | null;
  /** The theme's own card is see-through: what is behind it shows. */
  glass?: boolean;
}

/** Luminance of 18% gray, the middle a reader sees between black and white. */
const MIDDLE = 0.18;
/** Below this opacity a color mostly shows what is behind it. */
const SOLID_ENOUGH = 0.5;

const NUMBER = "([\\d.]+)";
const ALPHA = "(?:\\s*[,/]\\s*([\\d.]+%?))?";
const RGB = new RegExp(`^rgba?\\(\\s*${NUMBER}[\\s,]+${NUMBER}[\\s,]+${NUMBER}${ALPHA}\\s*\\)$`);
const SRGB = new RegExp(`^color\\(\\s*srgb\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}${ALPHA}\\s*\\)$`);

const alphaOf = (text: string | undefined) =>
  text === undefined ? 1 : text.endsWith("%") ? Number.parseFloat(text) / 100 : Number(text);

const linear = (channel: number) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/** A computed color's channels from 0 to 1 and its opacity, or null for a form not read. */
function parse(color: string): { rgb: number[]; alpha: number } | null {
  const text = color.trim();
  const rgb = RGB.exec(text);
  const parts = rgb ?? SRGB.exec(text);
  if (!parts) return null;
  const scale = rgb ? 255 : 1;
  const channels = parts.slice(1, 4).map((part) => Math.min(1, Number(part) / scale));
  const alpha = alphaOf(parts[4]);
  return [...channels, alpha].every(Number.isFinite) ? { rgb: channels, alpha } : null;
}

/**
 * The relative luminance of a computed color, 0 for black to 1 for white. Null for a
 * color that is mostly see-through (a glass card says nothing about the theme) and
 * for a form this does not read; the caller then decides without it.
 */
export function luminance(color: string): number | null {
  const parsed = parse(color);
  if (!parsed || parsed.alpha < SOLID_ENOUGH) return null;
  const [r, g, b] = parsed.rgb;
  const value = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return Math.round(value * 1e6) / 1e6;
}

/**
 * True for a card color that paints something and still lets the page show through.
 * A color that paints nothing is not glass: the theme set no card color (or one that
 * is not a color), and the card then draws its own solid one.
 */
export function isGlass(color: string | null | undefined): boolean {
  const parsed = color ? parse(color) : null;
  return parsed !== null && parsed.alpha > 0 && parsed.alpha < 1;
}

/**
 * Dark or light for the theme that draws these colors. Text against its card decides;
 * either alone decides against the middle gray; with neither, Home Assistant's own
 * answer stands, and dark when it gives none.
 */
export function schemeFor(colors: ThemeColors, haDark: boolean | undefined): Scheme {
  const text = colors.text ? luminance(colors.text) : null;
  const background = colors.background ? luminance(colors.background) : null;
  if (text !== null && background !== null && text !== background) {
    return text > background ? "dark" : "light";
  }
  if (text !== null && background === null) return text > MIDDLE ? "dark" : "light";
  if (background !== null && text === null) return background < MIDDLE ? "dark" : "light";
  return haDark === false ? "light" : "dark";
}

/** The first of the colors that is solid enough to say something, or null. */
export function solidOf(candidates: (string | null | undefined)[]): string | null {
  return candidates.find((color) => color && luminance(color) !== null) ?? null;
}

/**
 * The theme's text and card colors at `probe`, an element inside the card. The browser
 * resolves the variables and gives back plain rgb(), whatever form the theme wrote.
 *
 * The card's color is looked for in the order the frame is painted from: the theme's
 * card, then its plain card color, then the page. A glass card is passed over for
 * what shows through it.
 *
 * The text is read through `color` and the card through `background-color`, and the
 * difference matters. A theme may paint its cards with something that is not a color,
 * a gradient for one. That makes the declaration invalid: `color` then inherits, and
 * would hand back the text color as if it were the card's; `background-color` does not
 * inherit and falls back to transparent, which is passed over.
 */
export function readThemeColors(probe: HTMLElement): ThemeColors {
  const text = () => {
    probe.style.color = "var(--primary-text-color)";
    return getComputedStyle(probe).color;
  };
  const card = (variable: string) => {
    probe.style.backgroundColor = `var(${variable}, transparent)`;
    return getComputedStyle(probe).backgroundColor;
  };
  const own = card("--ha-card-background");
  return {
    text: text(),
    background: solidOf([own, card("--card-background-color"), card("--primary-background-color")]),
    // Only the card the frame is painted from: a see-through page color behind a solid
    // card does not make the card glass.
    glass: isGlass(own),
  };
}

/** The part of `hass.themes` that says which theme is in use. */
export interface ThemeState {
  theme?: string;
  darkMode?: boolean;
}

const flagScheme = (themes: ThemeState | undefined): Scheme =>
  themes?.darkMode === false ? "light" : "dark";

/**
 * Keeps a card's dark or light mode current without reading styles on every `hass`.
 *
 * Home Assistant sets `hass` on every state change in the house, so the colors are
 * read when the theme named there changes, and once more a moment later: `hass` can
 * name a theme before its variables reach the page. `read` gives null while the card
 * cannot be read (it is not on the page); the flag stands in until it can.
 */
export class SchemeWatch {
  #key: string | null = null;
  #scheme: Scheme = "dark";
  #background: string | null = null;
  #glass = false;
  #themes: ThemeState | undefined;

  constructor(
    private readonly read: () => ThemeColors | null,
    private readonly later: (fn: () => void) => void,
    /** Called when the second reading differs from the first. */
    private readonly onChange: (scheme: Scheme) => void,
  ) {}

  /** The solid color the theme's cards are, when one could be read. */
  get background(): string | null {
    return this.#background;
  }

  /** Whether the theme's own card is see-through, as last read. */
  get glass(): boolean {
    return this.#glass;
  }

  /** Read the colors again at the next call, though the theme has the same name. */
  reset() {
    this.#key = null;
  }

  current(themes: ThemeState | undefined): Scheme {
    this.#themes = themes;
    const key = `${themes?.theme ?? ""}|${themes?.darkMode ?? ""}`;
    if (key === this.#key) return this.#scheme;
    if (!this.#take()) return flagScheme(themes);
    this.#key = key;
    this.later(() => {
      const before = this.#seen();
      if (this.#take() && this.#seen() !== before) this.onChange(this.#scheme);
    });
    return this.#scheme;
  }

  /** Everything the card draws from, as one string to compare. */
  #seen(): string {
    return `${this.#scheme}|${this.#background}|${this.#glass}`;
  }

  #take(): boolean {
    const colors = this.read();
    if (!colors) return false;
    this.#scheme = schemeFor(colors, this.#themes?.darkMode);
    this.#background = colors.background ?? null;
    this.#glass = colors.glass === true;
    return true;
  }
}
