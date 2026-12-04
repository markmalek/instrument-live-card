// Serves the demo page with the card's built file beside it, as the published demo
// site has them.
//
//   npm run demo        builds the card, then serves http://localhost:5174

import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT ?? 5174);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

/** The file a path names: from demo/, else from dist/. Null for anything outside them. */
function fileFor(path: string): string | null {
  const clean = normalize(path === "/" ? "/index.html" : path);
  if (clean.includes("..")) return null;
  for (const folder of ["demo", "dist"]) {
    const file = join(root, folder, clean);
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

createServer((request, response) => {
  const file = fileFor(new URL(request.url ?? "/", "http://localhost").pathname);
  if (!file) {
    response.writeHead(404).end("Not found");
    return;
  }
  response.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": "no-store",
  });
  createReadStream(file).pipe(response);
}).listen(PORT, () => console.log(`The demo is at http://localhost:${PORT}`));
