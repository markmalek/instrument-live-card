// The live card's picture box: a new picture fades in over the old one, then the old goes.
//
// Pictures can change faster than a fade takes, so every step that runs later checks
// that its picture is still the one asked for, and still in the box. The last picture
// asked for is always the one left showing.

export class PictureSwap {
  #box: HTMLElement;
  #empty?: HTMLElement;
  #fadeMs: number;
  #current: string | null = null;
  /** The latest picture's img, once it has loaded. */
  #loaded?: HTMLImageElement;
  #timers = new Set<ReturnType<typeof setTimeout>>();
  #onError?: (url: string) => void;

  /** `onError` hears of the picture asked for last when it fails to load. */
  constructor(
    box: HTMLElement,
    empty: HTMLElement | undefined,
    fadeMs: number,
    onError?: (url: string) => void,
  ) {
    this.#box = box;
    this.#empty = empty;
    this.#fadeMs = fadeMs;
    this.#onError = onError;
  }

  /** The picture's address now shown, or being faded in. */
  get current() {
    return this.#current;
  }

  show(url: string | null, alt: string) {
    const box = this.#box;
    // No picture at all, from the start: the text that stands in for one shows.
    if (!url && this.#empty) this.#empty.hidden = false;
    if (url === this.#current) return;
    this.#current = url;
    this.#loaded = undefined;
    if (this.#empty) this.#empty.hidden = !!url;
    if (!url) {
      this.#cancel();
      box.replaceChildren();
      return;
    }
    const img = box.ownerDocument.createElement("img");
    img.alt = alt;
    img.decoding = "async";
    const first = !box.firstElementChild;
    if (!first) img.setAttribute("data-entering", "");
    const live = () => this.#current === url && img.parentNode === box;
    img.addEventListener(
      "load",
      () => {
        if (!live()) return;
        this.#loaded = img;
        if (first) return;
        // A frame later, so the browser has drawn the new picture at opacity 0 first.
        this.#later(16, () => {
          if (live()) img.removeAttribute("data-entering");
        });
        this.#later(this.#fadeMs + 50, () => {
          if (live()) this.#dropAllBut(img);
        });
      },
      { once: true },
    );
    img.addEventListener(
      "error",
      () => {
        if (this.#current !== url) return;
        img.remove();
        if (!box.firstElementChild && this.#empty) this.#empty.hidden = false;
        this.#onError?.(url);
      },
      { once: true },
    );
    img.src = url;
    box.append(img);
  }

  /** Forget the current picture, so the next one is shown afresh, and stop pending steps. */
  reset() {
    this.#cancel();
    this.#current = null;
    this.#loaded = undefined;
  }

  /** Stop pending steps, finishing a loaded picture's fade at once. */
  settle() {
    this.#cancel();
    const img = this.#loaded;
    if (!img || img.parentNode !== this.#box) return;
    img.removeAttribute("data-entering");
    this.#dropAllBut(img);
  }

  #dropAllBut(img: HTMLImageElement) {
    for (const old of [...this.#box.children]) if (old !== img) old.remove();
  }

  #later(ms: number, step: () => void) {
    const timer = setTimeout(() => {
      this.#timers.delete(timer);
      step();
    }, ms);
    this.#timers.add(timer);
  }

  #cancel() {
    for (const timer of this.#timers) clearTimeout(timer);
    this.#timers.clear();
  }
}
