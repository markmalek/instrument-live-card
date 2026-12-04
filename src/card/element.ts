// The live card's custom element: a picture that a button swaps for the camera's feed.
// With no camera set it is the picture alone, which still fades when it changes.
//
// The card has no dependencies. It builds its few elements once and changes only what
// moves: the picture's address, the button's words and the `data-phase` attribute on
// the host that the stylesheet reads. Each device keeps its own phase; nothing is
// written to Home Assistant.

import { readThemeColors, SchemeWatch } from "../shared/scheme";
import { type LiveConfig, type Overlay, parseConfig, type RawConfig, TAG } from "./config";
import { configForm } from "./editor";
import { cornersIn, fittedBox, overlayLook, screenSize, warpTransform } from "./overlay";
import { nextPhase, type Phase, type PhaseEvent } from "./phase";
import { cameraOnline, type HaState, pictureFor } from "./picture";
import { firstFrame, loadPlayer, makePlayer, type StreamPlayer } from "./stream";
import { FADE_MS, PICTURE_FADE_MS, STYLES } from "./styles";
import { PictureSwap } from "./swap";

export { TAG };

/** Set by the bundler to the release's version; absent when the source runs unbundled. */
declare const __CARD_VERSION__: string | undefined;

/** The part of Home Assistant's `hass` object this card reads. */
interface Hass {
  states: Record<string, HaState>;
  hassUrl?: (path: string) => string;
  themes?: { darkMode?: boolean; theme?: string };
}

/** How long the feed may take to show its first frame, in milliseconds. */
const CONNECT_TIMEOUT = 20000;
/** How long "No signal" stays on the button, in milliseconds. */
const NOTICE_MS = 3000;
/** The width a masonry view's column is taken to be, and the height of one of its rows. */
const MASONRY_WIDTH = 450;
const MASONRY_ROW = 50;

/** One overlay on the card: its config and the elements that draw it. */
interface OverlayView {
  overlay: Overlay;
  /** Covers the card's picture; carries the mask and fades the overlay in and out. */
  root: HTMLDivElement;
  /** The screen: a box the size of the screen, warped onto its corners. */
  screen: HTMLDivElement;
  swap: PictureSwap;
  /** The mask's address as last set, so it is set again only when it changes. */
  mask?: string;
  showing: boolean;
  /** Clears the picture once the overlay has faded out. */
  clear?: ReturnType<typeof setTimeout>;
  /** The address of a picture that failed to load; the overlay stays hidden while it is the one offered. */
  failed?: string;
}

const CLOSE_ICON =
  '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

class InstrumentLiveCard extends HTMLElement {
  #config?: LiveConfig;
  #hass?: Hass;
  #phase: Phase = "picture";
  #frame?: HTMLDivElement;
  #streamBox?: HTMLDivElement;
  #photo?: HTMLDivElement;
  /** The part a tap opens an entity or a view from: the whole picture, under the button. */
  #tap?: HTMLDivElement;
  #button?: HTMLButtonElement;
  #word?: HTMLSpanElement;
  #empty?: HTMLDivElement;
  /** A hidden element the theme's colors are read from. */
  #probe?: HTMLSpanElement;
  #player?: StreamPlayer;
  /** Stops the wait for a first frame when the card stops connecting. */
  #connecting?: AbortController;
  #expiry?: ReturnType<typeof setTimeout>;
  #teardown?: ReturnType<typeof setTimeout>;
  #notice?: ReturnType<typeof setTimeout>;
  #swap?: PictureSwap;
  /** Holds the overlays; covers the picture as it is drawn in the frame. */
  #stage?: HTMLDivElement;
  #overlays: OverlayView[] = [];
  #resize?: ResizeObserver;
  /** Keeps dark or light current from the theme's own colors (scheme.ts). */
  readonly #watch = new SchemeWatch(
    () => (this.#probe && this.isConnected ? readThemeColors(this.#probe) : null),
    (fn) => requestAnimationFrame(fn),
    () => this.#paintTheme(),
  );
  #onVisibility = () => {
    if (document.hidden) this.#send("hidden");
  };

  setConfig(raw: RawConfig) {
    const config = parseConfig(raw);
    const camera = this.#config?.camera;
    this.#config = config;
    if (camera && camera !== config.camera) this.#send("hidden");
    this.#shape();
    this.#swap?.reset();
    this.#buildOverlays();
    this.#update();
  }

  set hass(hass: Hass) {
    this.#hass = hass;
    this.#update();
  }

  connectedCallback() {
    if (!this.shadowRoot) this.#build();
    this.#shape();
    document.addEventListener("visibilitychange", this.#onVisibility);
    if (typeof ResizeObserver !== "undefined" && this.#frame) {
      this.#resize ??= new ResizeObserver(() => this.#layoutOverlays());
      this.#resize.observe(this.#frame);
    }
    // A card can come back under another view's theme: read the colors again.
    this.#watch.reset();
    this.#update();
  }

  disconnectedCallback() {
    document.removeEventListener("visibilitychange", this.#onVisibility);
    this.#resize?.disconnect();
    // Leaving the page stops the feed at once, with no fade to wait for.
    this.#send("hidden");
    this.#dropPlayer();
    this.#swap?.settle();
    for (const view of this.#overlays) {
      clearTimeout(view.clear);
      view.swap.settle();
    }
  }

  /** The card's height for a masonry view, in rows of about 50 pixels. */
  getCardSize() {
    const ratio = this.#config?.ratio ?? 16 / 9;
    return Math.max(1, Math.round(MASONRY_WIDTH / ratio / MASONRY_ROW));
  }

  /** The card's place in a sections view: a whole section wide, or half of one. */
  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  /** The picker's preview: the first camera, else anything that has a picture of its own. */
  static getStubConfig(hass: Hass): RawConfig {
    const ids = Object.keys(hass.states);
    const camera = ids.find((id) => id.startsWith("camera."));
    if (camera) return { camera_entity: camera };
    const pictured = ids.find((id) => {
      const picture = hass.states[id]?.attributes?.entity_picture;
      return typeof picture === "string" && picture !== "";
    });
    return pictured ? { image_entity: pictured } : { camera_entity: "camera.example" };
  }

  /** The card's visual editor: a form Home Assistant draws (editor.ts). */
  static getConfigForm() {
    return configForm();
  }

  #build() {
    const shadow = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = STYLES;
    // Home Assistant's own card frame. On a page without it, the stylesheet draws one.
    const card = document.createElement("ha-card");

    this.#frame = document.createElement("div");
    this.#frame.className = "lc";
    this.#streamBox = document.createElement("div");
    this.#streamBox.className = "lc-stream";
    this.#streamBox.hidden = true;
    this.#photo = document.createElement("div");
    this.#photo.className = "lc-photo";
    this.#empty = document.createElement("div");
    this.#empty.className = "lc-empty";
    this.#empty.hidden = true;
    this.#swap = new PictureSwap(this.#photo, this.#empty, PICTURE_FADE_MS);
    // The overlays line up with the picture once it has loaded and its size is known.
    this.#photo.addEventListener("load", () => this.#layoutOverlays(), true);
    const over = document.createElement("div");
    over.className = "lc-over";
    this.#stage = document.createElement("div");
    this.#stage.className = "lc-stage";
    over.append(this.#stage);

    this.#tap = document.createElement("div");
    this.#tap.className = "lc-tap";
    this.#tap.setAttribute("role", "button");
    this.#tap.tabIndex = 0;
    this.#tap.hidden = true;
    this.#tap.addEventListener("click", () => this.#act());
    this.#tap.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      // Space would scroll the page; the key is a press on the picture instead.
      if (this.#act()) event.preventDefault();
    });

    this.#button = document.createElement("button");
    this.#button.type = "button";
    this.#button.className = "lc-btn";
    const dot = document.createElement("span");
    dot.className = "lc-dot";
    this.#word = document.createElement("span");
    const close = document.createElement("span");
    close.className = "lc-close";
    close.innerHTML = CLOSE_ICON;
    this.#button.append(dot, this.#word, close);
    this.#button.addEventListener("click", (event) => {
      event.stopPropagation();
      if (this.#button?.getAttribute("aria-disabled") === "true") return;
      if (!this.#config?.camera) return;
      this.#send("tap");
    });

    this.#frame.append(this.#streamBox, this.#photo, over, this.#empty, this.#tap, this.#button);
    card.append(this.#frame);
    this.#probe = document.createElement("span");
    this.#probe.hidden = true;
    shadow.append(style, card, this.#probe);
    this.dataset.phase = this.#phase;
    this.#buildOverlays();
  }

  /** The frame's shape and how the picture fills it, for the stylesheet. */
  #shape() {
    const config = this.#config;
    if (!config || !this.#frame) return;
    this.#frame.style.setProperty("--lc-ratio", String(config.ratio));
    this.#frame.style.setProperty("--lc-fit", config.fit);
  }

  /** Dark or light, set on the host for the CSS. */
  #paintTheme() {
    if (!this.isConnected) return;
    const mode = this.#watch.current(this.#hass?.themes);
    if (this.dataset.mode !== mode) this.dataset.mode = mode;
  }

  /** The entity whose dialog a tap opens: the one named, else the camera, else the image entity. */
  #tapEntity(config: LiveConfig): string | undefined {
    if (config.tap.action !== "more-info") return undefined;
    return config.tap.entity ?? config.camera ?? config.imageEntity;
  }

  /**
   * A tap on the picture, or Enter or Space. more-info asks Home Assistant to open the
   * entity's dialog; navigate hands the path to Home Assistant, which moves to it as its
   * own cards do, without loading the page again. True when the press did something.
   */
  #act(): boolean {
    const config = this.#config;
    if (!config || config.tap.action === "none") return false;
    if (config.tap.action === "more-info") {
      const entityId = this.#tapEntity(config);
      if (!entityId) return false;
      this.#fire("hass-more-info", { entityId });
      return true;
    }
    const navigate = {
      action: "navigate",
      navigation_path: config.tap.path,
      navigation_replace: config.tap.replace,
    };
    this.#fire("hass-action", { config: { tap_action: navigate }, action: "tap" });
    return true;
  }

  #fire(type: string, detail: unknown) {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  /** Show the part a tap acts on only when a tap does something, and say what it does. */
  #paintTap() {
    const config = this.#config;
    const tap = this.#tap;
    if (!config || !tap) return;
    const entity = this.#tapEntity(config);
    const acts = config.tap.action === "navigate" || !!entity;
    if (tap.hidden === acts) tap.hidden = !acts;
    if (!acts) return;
    // The entity a tap opens names the part, as on the other Instrument cards.
    if (entity) {
      if (tap.dataset.entity !== entity) tap.dataset.entity = entity;
    } else if (tap.dataset.entity !== undefined) {
      delete tap.dataset.entity;
    }
    const friendly = entity ? this.#hass?.states[entity]?.attributes?.friendly_name : undefined;
    const name = config.name ?? (typeof friendly === "string" ? friendly : undefined);
    const action = entity ? config.labels.show_details : config.labels.open_view;
    const label = name ? `${name}: ${action}` : action;
    if (tap.getAttribute("aria-label") !== label) tap.setAttribute("aria-label", label);
  }

  /** Make one view per overlay in the config, replacing any from an earlier config. */
  #buildOverlays() {
    const stage = this.#stage;
    if (!stage) return;
    for (const view of this.#overlays) clearTimeout(view.clear);
    this.#overlays = (this.#config?.overlays ?? []).map((overlay) => {
      const root = document.createElement("div");
      root.className = "lc-ov";
      root.style.setProperty("--lc-ov-fit", overlay.fit);
      root.style.setProperty("--lc-ov-dim", String(overlay.dim));
      const screen = document.createElement("div");
      screen.className = "lc-screen";
      const art = document.createElement("div");
      art.className = "lc-art";
      screen.append(art);
      if (overlay.glare) {
        const glare = document.createElement("div");
        glare.className = "lc-glare";
        screen.append(glare);
      }
      root.append(screen);
      const view: OverlayView = {
        overlay,
        root,
        screen,
        showing: false,
        // A picture that does not load fades its overlay out, rather than leave a black
        // screen, until another picture is offered or the overlay is next shown.
        swap: new PictureSwap(art, undefined, PICTURE_FADE_MS, (url) => {
          view.failed = url;
          root.removeAttribute("data-on");
          root.removeAttribute("data-dim");
          // Let the swap forget the failed picture now, so asking for it again (the state
          // going off and back on before the fade-out clears it) loads it afresh.
          view.swap.show(null, "");
        }),
      };
      return view;
    });
    stage.replaceChildren(...this.#overlays.map((view) => view.root));
    this.#layoutOverlays();
  }

  /**
   * Put the stage over the picture as the frame draws it (cropped by `cover`, or with
   * room left by `contain`), then warp each overlay's screen onto its corners.
   */
  #layoutOverlays() {
    const stage = this.#stage;
    const photo = this.#photo;
    const config = this.#config;
    if (!stage || !photo || !config || !this.#overlays.length) return;
    const picture = [...photo.querySelectorAll("img")]
      .reverse()
      .find((img) => img.naturalWidth > 0);
    const frame = { width: photo.clientWidth, height: photo.clientHeight };
    if (!picture || !frame.width || !frame.height) {
      stage.hidden = true;
      return;
    }
    const natural = { width: picture.naturalWidth, height: picture.naturalHeight };
    const box = fittedBox(frame, natural, config.fit);
    stage.hidden = false;
    stage.style.left = `${box.x}px`;
    stage.style.top = `${box.y}px`;
    stage.style.width = `${box.width}px`;
    stage.style.height = `${box.height}px`;
    for (const view of this.#overlays) {
      const quad = cornersIn(box, view.overlay.corners);
      const size = screenSize(quad);
      view.screen.style.width = `${size.width}px`;
      view.screen.style.height = `${size.height}px`;
      view.screen.style.transform = warpTransform(quad, size.width, size.height);
      // The dark inner edge scales with the screen.
      view.screen.style.setProperty(
        "--lc-ov-edge",
        `${Math.round(Math.min(size.width, size.height) * 0.12)}px`,
      );
    }
  }

  /** Show, dim or fade out each overlay for its entity's state now. */
  #paintOverlays(hass: Hass) {
    for (const view of this.#overlays) {
      const { overlay, root } = view;
      if (overlay.mask !== undefined) {
        const mask = this.#onHa(overlay.mask, hass) ?? overlay.mask;
        if (view.mask !== mask) {
          view.mask = mask;
          // parseConfig keeps quotes, backslashes and line breaks out of the address.
          root.style.setProperty("-webkit-mask-image", `url("${mask}")`);
          root.style.setProperty("mask-image", `url("${mask}")`);
        }
      }
      const look = overlayLook(overlay, hass.states);
      // Hidden by its state: forget a failed picture, so it is tried again next time.
      if (!look.show) view.failed = undefined;
      const picture = this.#onHa(look.picture, hass);
      const show = look.show && picture !== view.failed;
      root.toggleAttribute("data-on", show);
      root.toggleAttribute("data-dim", show && look.dim);
      if (show) {
        clearTimeout(view.clear);
        view.clear = undefined;
        view.showing = true;
        view.swap.show(picture, "");
      } else if (view.showing) {
        // Keep the picture while the overlay fades out, then let it go, so the next
        // time it shows it starts from its new picture, not from this one.
        view.showing = false;
        clearTimeout(view.clear);
        view.clear = setTimeout(() => {
          if (!view.showing) view.swap.show(null, "");
        }, PICTURE_FADE_MS + 50);
      }
    }
  }

  /** A path on Home Assistant (/local/..., /api/...) with its address, for the companion apps. */
  #onHa(url: string | null, hass: Hass): string | null {
    return url?.startsWith("/") && hass.hassUrl ? hass.hassUrl(url) : url;
  }

  /** Move to the phase `event` leads to, and start or stop what that phase needs. */
  #send(event: PhaseEvent) {
    const from = this.#phase;
    const to = nextPhase(from, event);
    if (to === from) return;
    this.#phase = to;
    this.dataset.phase = to;

    if (to === "connecting") this.#connect();
    if (to === "live") this.#startExpiry();
    if (to === "picture") {
      this.#connecting?.abort();
      this.#connecting = undefined;
      clearTimeout(this.#expiry);
      // Hidden or gone: nobody sees a fade, so the feed stops now. Otherwise it stops
      // once the picture has faded back over it.
      if (event === "hidden" || from === "connecting") this.#dropPlayer();
      else this.#teardown = setTimeout(() => this.#dropPlayer(), FADE_MS + 50);
      if (event === "failed") this.#showNotice();
    }
    this.#paintButton();
  }

  async #connect() {
    const config = this.#config;
    if (!config?.camera || !this.#streamBox) return;
    clearTimeout(this.#teardown);
    const attempt = new AbortController();
    this.#connecting = attempt;

    if (!(await loadPlayer(config.camera))) {
      if (!attempt.signal.aborted) this.#send("failed");
      return;
    }
    if (attempt.signal.aborted) return;

    if (!this.#player) {
      const player = makePlayer();
      player.muted = true;
      player.controls = false;
      player.fitMode = config.fit;
      this.#player = player;
      this.#syncPlayer();
      this.#streamBox.replaceChildren(player);
    }
    this.#streamBox.hidden = false;

    const ready = await firstFrame(this.#player, CONNECT_TIMEOUT, attempt.signal);
    if (attempt.signal.aborted) return;
    this.#send(ready ? "ready" : "failed");
  }

  #startExpiry() {
    clearTimeout(this.#expiry);
    const seconds = this.#config?.timeout ?? 0;
    if (seconds > 0) this.#expiry = setTimeout(() => this.#send("expired"), seconds * 1000);
  }

  #dropPlayer() {
    clearTimeout(this.#teardown);
    this.#player?.remove();
    this.#player = undefined;
    if (this.#streamBox) this.#streamBox.hidden = true;
  }

  #showNotice() {
    clearTimeout(this.#notice);
    this.#button?.setAttribute("data-notice", "");
    this.#notice = setTimeout(() => {
      this.#button?.removeAttribute("data-notice");
      this.#paintButton();
    }, NOTICE_MS);
  }

  /**
   * The camera's state goes to the player, which reads its token from it, and so does
   * `hass`, which the player of an older Home Assistant needs to open the stream.
   */
  #syncPlayer() {
    const player = this.#player;
    if (!player) return;
    const camera = this.#config?.camera;
    const state = camera ? this.#hass?.states[camera] : undefined;
    if (player.hass !== this.#hass) player.hass = this.#hass;
    if (state && player.stateObj !== state) player.stateObj = state;
  }

  #paintButton() {
    const config = this.#config;
    const button = this.#button;
    if (!config || !button || !this.#word) return;
    // A card with no camera has no feed to offer, so it has no button.
    button.hidden = !config.camera;
    if (!config.camera) return;
    const labels = config.labels;
    const online = cameraOnline(this.#hass?.states[config.camera]);
    const notice = button.hasAttribute("data-notice");
    let word = labels.live;
    if (!online && this.#phase === "picture") word = labels.offline;
    else if (notice) word = labels.no_signal;
    else if (this.#phase === "connecting") word = labels.connecting;
    if (this.#word.textContent !== word) this.#word.textContent = word;

    const name = config.name ? `${config.name}: ` : "";
    const action = this.#phase === "picture" ? labels.show_live : labels.show_picture;
    button.setAttribute("aria-label", `${name}${online ? action : labels.offline}`);
    button.setAttribute("aria-pressed", String(this.#phase !== "picture"));
    button.setAttribute("aria-disabled", String(!online && this.#phase === "picture"));
  }

  #update() {
    const config = this.#config;
    const hass = this.#hass;
    if (!config || !hass || !this.#photo) return;
    this.#paintTheme();
    this.#syncPlayer();
    const camera = config.camera;
    if (camera && !cameraOnline(hass.states[camera]) && this.#phase !== "picture") {
      this.#send("failed");
    }
    this.#paintButton();
    this.#paintTap();
    if (this.#empty && this.#empty.textContent !== (config.name ?? "")) {
      this.#empty.textContent = config.name ?? "";
    }
    // A path on Home Assistant (/local/..., /api/...) needs its address when the
    // dashboard is served from elsewhere, as in the companion apps.
    this.#swap?.show(this.#onHa(pictureFor(config, hass.states), hass), config.name ?? "");
    this.#paintOverlays(hass);
    this.#layoutOverlays();
  }
}

if (!customElements.get(TAG)) {
  customElements.define(TAG, InstrumentLiveCard);
  const w = window as Window & { customCards?: Record<string, unknown>[] };
  w.customCards ??= [];
  w.customCards.push({
    type: TAG,
    name: "Instrument Live",
    description:
      "A picture that fades when it changes, with a button that swaps it for a camera's live feed.",
    preview: true,
    documentationURL: "https://github.com/markmalek/instrument-live-card",
  });
  const version = typeof __CARD_VERSION__ === "string" ? __CARD_VERSION__ : "dev";
  console.info(`${TAG} ${version}`);
}
