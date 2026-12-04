// Bundles the card into one file, named after the package: dist/<name>.js.
//
//   npm run build
//
// The Home Assistant Marketplace installs one JavaScript file whose name is the
// repository's, so the package's name, the repository's and the file's are the same.
// The release workflow attaches the file to each release; it is not kept in git.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { name, version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  name: string;
  version: string;
};

// esbuild has already printed what failed; the exit code tells the caller to stop.
build({
  absWorkingDir: root,
  entryPoints: ["src/index.ts"],
  outfile: `dist/${name}.js`,
  bundle: true,
  format: "esm",
  target: "es2022",
  platform: "browser",
  minify: true,
  legalComments: "none",
  // The card prints its version to the console, so a dashboard shows which one it runs.
  define: { __CARD_VERSION__: JSON.stringify(version) },
  logLevel: "info",
}).catch(() => {
  process.exitCode = 1;
});
