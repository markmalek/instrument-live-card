// Checks on the repository itself: what the Marketplace needs, what a release needs,
// and that the shared files are still the template's.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { TAG } from "../src/card/config";
import { SCHEMA } from "../src/card/editor";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const json = <T>(path: string) => JSON.parse(read(path)) as T;

const pkg = json<{ name: string; version: string }>("package.json");
const readme = read("README.md");

test("the package, the card's tag and the file the Marketplace installs share one name", () => {
  // The Marketplace looks for a file named after the repository, and the build names
  // the file after the package.
  assert.equal(pkg.name, TAG);
  assert.match(read("scripts/build.ts"), /outfile: `dist\/\$\{name\}\.js`/);
});

test("hacs.json has what the Marketplace reads", () => {
  const hacs = json<Record<string, unknown>>("hacs.json");
  assert.equal(typeof hacs.name, "string");
  // There is no built file on the default branch, so it is not offered as a version.
  assert.equal(hacs.hide_default_branch, true);
  // The oldest Home Assistant the card was tried on, which the README states too.
  const [year, month] = String(hacs.homeassistant).split(".");
  assert.match(String(hacs.homeassistant), /^\d{4}\.\d{1,2}\.\d+$/);
  assert.ok(readme.includes(`Home Assistant ${year}.${month} or later`));
});

test("the version in package.json is the changelog's newest release", () => {
  const headings = [...read("CHANGELOG.md").matchAll(/^## (.+)$/gm)].map((match) => match[1]);
  assert.equal(headings[0], "Unreleased");
  assert.equal(headings[1], pkg.version);
});

test("the README's images and links are full URLs", () => {
  // The Marketplace shows the README inside Home Assistant, where a path relative to
  // the repository leads nowhere.
  const targets = [
    ...[...readme.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]),
    ...[...readme.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]),
  ];
  assert.ok(targets.length > 5);
  for (const target of targets) {
    assert.ok(/^https:\/\//.test(target) || target.startsWith("#"), `${target} is a full URL`);
  }
  // The catalog checks that a dashboard card's README has images.
  assert.ok(/<img [^>]*src="https:\/\/raw\.githubusercontent\.com\//.test(readme));
});

test("every image the README shows is in the repository", () => {
  const assets = readdirSync(new URL("../assets", import.meta.url));
  const shown = [...readme.matchAll(/\/main\/assets\/([^"\s)]+)/g)].map((match) => match[1]);
  assert.ok(shown.length > 0);
  for (const file of shown) assert.ok(assets.includes(file), `assets/${file} exists`);
});

test("the README documents every option the editor offers", () => {
  const names = JSON.stringify(SCHEMA).matchAll(/"name":"([a-z_]+)"/g);
  for (const [, name] of names) {
    assert.ok(readme.includes(`\`${name}\``), `the README mentions ${name}`);
  }
});

test("the shared files are the ones the lock names", () => {
  // src/shared/ holds copies of the card template's files. An edit made here would be
  // lost at the next sync, and would let this card drift from the others.
  const lock = json<{ files: Record<string, string> }>("src/shared/shared.lock.json");
  const present = readdirSync(new URL("../src/shared", import.meta.url)).filter((file) =>
    file.endsWith(".ts"),
  );
  assert.deepEqual(present.sort(), Object.keys(lock.files).sort());
  for (const [file, hash] of Object.entries(lock.files)) {
    const actual = createHash("sha256")
      .update(read(`src/shared/${file}`))
      .digest("hex");
    assert.equal(actual, hash, `src/shared/${file} matches the lock`);
  }
});
