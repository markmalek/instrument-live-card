// Keeps the files in src/shared/ the same as the ones every Instrument card uses.
//
//   npm run sync:shared            fetch the template's files and rewrite the lock
//   npm run sync:shared -- --check fail if the template's files differ from this repo's
//
// The files in src/shared/ are copies. Their originals live in the card template
// repository, so a fix made there reaches every card. Do not edit them here: a test
// (test/repo.test.ts) fails when a file no longer matches src/shared/shared.lock.json,
// and a weekly workflow runs the check above against the template.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

interface Lock {
  /** The repository that holds the originals, as owner/name. */
  source: string;
  /** The folder in that repository, and in this one. */
  path: string;
  /** Each shared file this card uses, with the SHA-256 of its text. */
  files: Record<string, string>;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const lockPath = join(root, "src/shared/shared.lock.json");
const lock = JSON.parse(readFileSync(lockPath, "utf8")) as Lock;
const check = process.argv.includes("--check");

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

async function original(file: string): Promise<string> {
  const url = `https://raw.githubusercontent.com/${lock.source}/main/${lock.path}/${file}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
  return response.text();
}

const changed: string[] = [];
for (const file of Object.keys(lock.files)) {
  const text = await original(file);
  if (sha256(text) === lock.files[file]) continue;
  changed.push(file);
  if (check) continue;
  writeFileSync(join(root, lock.path, file), text);
  lock.files[file] = sha256(text);
}

if (!changed.length) {
  console.log("The shared files match the template.");
} else if (check) {
  console.error(`These shared files differ from ${lock.source}: ${changed.join(", ")}.`);
  console.error("Run `npm run sync:shared`, then `npm run check`, and open a pull request.");
  process.exitCode = 1;
} else {
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`Updated ${changed.join(", ")} and the lock. Run \`npm run check\`.`);
}
