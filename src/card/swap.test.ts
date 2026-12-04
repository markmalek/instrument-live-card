import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { JSDOM } from "jsdom";
import { PictureSwap } from "./swap";

const FADE = 600;

let dom: JSDOM;
let box: HTMLElement;
let empty: HTMLElement;
let swap: PictureSwap;

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout"] });
  dom = new JSDOM("<!doctype html><div id=box></div><div id=empty hidden></div>");
  box = dom.window.document.getElementById("box") as HTMLElement;
  empty = dom.window.document.getElementById("empty") as HTMLElement;
  swap = new PictureSwap(box, empty, FADE);
});

afterEach(() => {
  mock.timers.reset();
  dom.window.close();
});

const imgs = () => [...box.querySelectorAll("img")];
const tick = (ms: number) => mock.timers.tick(ms);
const show = (name: string | null) => swap.show(name && `http://ha/${name}.png`, "Garden");

/** Fire `kind` on the newest img showing picture `name`. */
function fire(name: string, kind: "load" | "error") {
  const img = imgs()
    .filter((i) => i.src === `http://ha/${name}.png`)
    .at(-1);
  assert.ok(img, `no img for ${name}`);
  img.dispatchEvent(new dom.window.Event(kind));
}

/** Exactly one picture, `name`, fully faded in, with the "no picture" text hidden. */
function showsOnly(name: string) {
  const all = imgs();
  assert.deepEqual(
    all.map((i) => i.src),
    [`http://ha/${name}.png`],
  );
  assert.equal(all[0].hasAttribute("data-entering"), false);
  assert.equal(empty.hidden, true);
}

test("the first picture goes in at once, with no fade", () => {
  show("a");
  assert.equal(imgs()[0].hasAttribute("data-entering"), false);
  fire("a", "load");
  tick(1000);
  showsOnly("a");
  assert.equal(imgs()[0].alt, "Garden");
});

test("a new picture fades in over the old, which goes once the fade is done", () => {
  show("a");
  fire("a", "load");
  show("b");
  assert.equal(imgs()[1].hasAttribute("data-entering"), true);
  fire("b", "load");
  tick(16);
  assert.equal(imgs()[1].hasAttribute("data-entering"), false);
  assert.equal(imgs().length, 2);
  tick(FADE + 50 - 16 - 1);
  assert.equal(imgs().length, 2);
  tick(1);
  showsOnly("b");
});

test("A, B, then A again before B's fade ends leaves the new A", () => {
  show("a");
  fire("a", "load");
  show("b");
  fire("b", "load");
  tick(100);
  show("a");
  tick(FADE);
  fire("a", "load");
  tick(FADE + 50);
  showsOnly("a");
});

test("A, B, then A again with the new A loaded before B's timer leaves the new A", () => {
  show("a");
  fire("a", "load");
  show("b");
  fire("b", "load");
  tick(100);
  show("a");
  fire("a", "load");
  tick(2000);
  showsOnly("a");
});

test("A, B, C with B loaded first leaves C", () => {
  show("a");
  fire("a", "load");
  show("b");
  fire("b", "load");
  tick(100);
  show("c");
  tick(300);
  fire("c", "load");
  tick(2000);
  showsOnly("c");
});

test("a picture that loads after a newer one was asked for does nothing", () => {
  show("a");
  fire("a", "load");
  show("b");
  show("c");
  fire("b", "load");
  fire("c", "load");
  tick(2000);
  showsOnly("c");
});

test("a picture that loads after the newer one has loaded does nothing", () => {
  show("a");
  fire("a", "load");
  show("b");
  show("c");
  fire("c", "load");
  tick(100);
  fire("b", "load");
  tick(2000);
  showsOnly("c");
});

test("A, B, A where B never loads leaves the new A", () => {
  show("a");
  fire("a", "load");
  show("b");
  show("a");
  fire("a", "load");
  tick(2000);
  showsOnly("a");
});

test("a broken current picture goes, and with nothing left the empty text shows", () => {
  show("a");
  fire("a", "error");
  assert.equal(imgs().length, 0);
  assert.equal(empty.hidden, false);
});

test("a broken picture that is no longer current does nothing", () => {
  show("a");
  fire("a", "load");
  show("b");
  show("c");
  fire("b", "error");
  fire("c", "load");
  tick(2000);
  showsOnly("c");
});

test("onError hears of the current picture failing, not of one already replaced", () => {
  const failed: string[] = [];
  swap = new PictureSwap(box, empty, FADE, (url) => failed.push(url));
  show("a");
  show("b");
  fire("a", "error");
  assert.deepEqual(failed, []);
  fire("b", "error");
  assert.deepEqual(failed, ["http://ha/b.png"]);
});

test("a broken new picture leaves the old one showing", () => {
  show("a");
  fire("a", "load");
  show("b");
  fire("b", "error");
  tick(2000);
  showsOnly("a");
});

test("no picture empties the box and stops the pending steps", () => {
  show("a");
  fire("a", "load");
  show("b");
  fire("b", "load");
  show(null);
  assert.equal(imgs().length, 0);
  assert.equal(empty.hidden, false);
  assert.equal(swap.current, null);
  tick(2000);
  assert.equal(imgs().length, 0);
});

test("a reset mid-fade stops the pending steps, and the same picture shows afresh", () => {
  show("a");
  fire("a", "load");
  show("b");
  fire("b", "load");
  swap.reset();
  assert.equal(swap.current, null);
  tick(2000);
  assert.equal(imgs().length, 2);
  show("b");
  fire("b", "load");
  tick(2000);
  showsOnly("b");
});

test("settling mid-fade finishes the loaded picture at once", () => {
  show("a");
  fire("a", "load");
  show("b");
  fire("b", "load");
  swap.settle();
  showsOnly("b");
  tick(2000);
  showsOnly("b");
  assert.equal(swap.current, "http://ha/b.png");
});

test("settling before the new picture has loaded keeps the old one until it does", () => {
  show("a");
  fire("a", "load");
  show("b");
  swap.settle();
  assert.equal(imgs().length, 2);
  fire("b", "load");
  tick(2000);
  showsOnly("b");
});

test("with no picture from the start, the text that stands in for one shows", () => {
  assert.equal(empty.hidden, true);
  show(null);
  assert.equal(empty.hidden, false);
  assert.equal(imgs().length, 0);
});
