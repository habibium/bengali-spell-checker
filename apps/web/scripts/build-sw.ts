/** Writes dist/sw.js: offline/sw.ts plus the list of files it keeps. Runs after astro build. */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { join, relative, sep } from "node:path";

const root = join(import.meta.dirname, "..");
const dist = join(root, "dist");
// The films are too large to save on every visitor's device; the rest is never needed offline.
const SKIPPED = /^\/(_headers|_redirects|sw\.js|og\.jpg|bn_BD\/(COPYING|Copyright|README.*)|robots\.txt|(bn\/)?404\.html|sitemap.*|llms.*|[0-9a-f]{32}\.txt|app-.*\.(png|jpg)|.*\.mp4)$/;

const files: Record<string, string> = {};
let bytes = 0;
for (const name of readdirSync(dist, { recursive: true, encoding: "utf8" }).sort()) {
  const file = join(dist, name);
  const path = `/${relative(dist, file).split(sep).join("/")}`;
  if (!statSync(file).isFile() || SKIPPED.test(path)) continue;
  const body = readFileSync(file);
  bytes += body.length;
  files[path.replace(/index\.html$/, "")] = createHash("sha256").update(body).digest("hex").slice(0, 8);
}

const source = stripTypeScriptTypes(readFileSync(join(root, "offline/sw.ts"), "utf8"));
writeFileSync(join(dist, "sw.js"), `const FILES = ${JSON.stringify(files)};\n${source}`);
console.log(`sw.js keeps ${Object.keys(files).length} files, ${(bytes / 1e6).toFixed(1)} MB before compression`);
