import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { constants, gzipSync } from "node:zlib";
import * as esbuild from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(root, "../..");
const engine = join(repo, "packages/bengali-spell-checker");
const out = join(root, "dist");

const PARTS = ["aff", "dic", "freq", "variants", "removals", "names", "compounds"];
const LICENSES = ["Copyright", "README-bn_BD.txt", "COPYING"];
/** Base64 characters per file. The script editor stays usable at this size. */
const PART_SIZE = 480_000;

const read = (path) => readFileSync(join(root, "src", path), "utf8");

function ensureEngine() {
  const run = (script) => {
    const result = spawnSync("pnpm", ["--filter", "bengali-spell-checker", script], { cwd: repo, stdio: "inherit" });
    if (result.status !== 0) process.exit(result.status ?? 1);
  };
  if (!PARTS.every((name) => existsSync(join(engine, `dictionary/bn_BD.${name}`)))) run("build:dictionary");
  if (!existsSync(join(engine, "wasm/bengali_spell_checker_wasm_bg.wasm"))) run("build:wasm");
}

/** See `load` in src/worker/worker.ts for the layout. */
function packEngine() {
  const files = [
    ["wasm", readFileSync(join(engine, "wasm/bengali_spell_checker_wasm_bg.wasm"))],
    ...PARTS.map((name) => [name, readFileSync(join(engine, `dictionary/bn_BD.${name}`))]),
  ];
  const header = Buffer.from(JSON.stringify(files.map(([name, bytes]) => [name, bytes.length])));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(header.length);
  return gzipSync(Buffer.concat([length, header, ...files.map(([, bytes]) => bytes)]), { level: constants.Z_BEST_COMPRESSION });
}

async function bundle(entry, options) {
  const result = await esbuild.build({
    entryPoints: [join(root, "src", entry)],
    bundle: true,
    write: false,
    legalComments: "none",
    logLevel: "warning",
    ...options,
  });
  return result.outputFiles[0].text;
}

/**
 * HtmlService has treated `//` inside a template literal as a comment and dropped the rest of the
 * line, so the page's scripts carry no template literals and no `//` at all.
 */
async function bundleForPage(entry, define) {
  const code = await bundle(entry, {
    format: "iife",
    platform: "browser",
    target: ["chrome109", "firefox115", "safari16.4"],
    supported: { "template-literal": false },
    minify: true,
    define,
  });
  const safe = code.trim().replaceAll("//", "/\\/");
  if (safe.includes("//") || /<\/script|<!--/i.test(safe)) throw new Error(`${entry} contains text HtmlService may break`);
  return safe;
}

/** Apps Script finds functions by their top-level names and has no modules. */
async function bundleServer() {
  const code = await bundle("server/index.ts", { format: "esm", platform: "neutral", target: "es2020", charset: "utf8" });
  const exported = /\nexport \{[^}]*\};\s*$/;
  if (!exported.test(code)) throw new Error("the server bundle has no export list to remove");
  return `${code.replace(exported, "\n")}`;
}

ensureEngine();
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const save = (name, text) => writeFileSync(join(out, name), text);

const pack = packEngine();
const base64 = pack.toString("base64");
const count = Math.ceil(base64.length / PART_SIZE);
for (let index = 0; index < count; index++) {
  const part = base64.slice(index * PART_SIZE, (index + 1) * PART_SIZE);
  save(`Engine${index}.html`, `${part.match(/.{1,2000}/g).join("\n")}\n`);
}

const worker = await bundleForPage("worker/worker.ts", {});
const client = await bundleForPage("client/main.ts", {
  ENGINE_PARTS: String(count),
  ENGINE_SHA256: JSON.stringify(createHash("sha256").update(pack).digest("hex")),
});
const page = read("client/sidebar.html")
  .replace("/*STYLE*/", () => read("client/sidebar.css"))
  .replace("/*WORKER*/", () => worker)
  .replace("/*CLIENT*/", () => client);
save("Sidebar.html", page);
save("Code.js", await bundleServer());
save("appsscript.json", read("appsscript.json"));

const escape = (text) => text.replace(/[&<>]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const notices = LICENSES.map((name) => `<h2>${name}</h2>\n<pre>${escape(readFileSync(join(engine, "dictionary", name), "utf8"))}</pre>`);
notices.push(`<h2>LICENSE</h2>\n<pre>${escape(readFileSync(join(repo, "LICENSE"), "utf8"))}</pre>`);
save("Licenses.html", `<!doctype html>\n<title>Licenses</title>\n${notices.join("\n")}\n`);

const kb = (bytes) => `${Math.round(bytes / 1000)} kB`;
console.log(`dist: sidebar ${kb(page.length)}, engine ${kb(pack.length)} gzip in ${count} files (${kb(base64.length)} base64)`);
