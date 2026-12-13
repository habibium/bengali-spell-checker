import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { manifest } from "./manifest.mjs";

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(appRoot, "../..");
const packageRoot = join(repoRoot, "packages/bengali-spell-checker");
const version = JSON.parse(readFileSync(join(appRoot, "package.json"), "utf8")).version;

const args = process.argv.slice(2);
const watch = args.includes("--watch");
const requested = args.filter((arg) => arg === "chrome" || arg === "firefox");
const targets = requested.length > 0 ? requested : ["chrome", "firefox"];

const DICTIONARY = ["bn_BD.aff", "bn_BD.dic", "bn_BD.freq", "bn_BD.variants", "bn_BD.removals", "bn_BD.names", "bn_BD.compounds"];
const LICENSES = ["COPYING", "Copyright", "README-bn_BD.txt"];

function runPnpm(pnpmArgs) {
  const result = spawnSync("pnpm", pnpmArgs, { cwd: repoRoot, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function ensurePackageArtifacts() {
  const dictionaryReady = DICTIONARY.every((name) => existsSync(join(packageRoot, "dictionary", name)));
  const wasmReady = existsSync(join(packageRoot, "wasm/bengali_spell_checker_wasm_bg.wasm"));
  if (!dictionaryReady) runPnpm(["--filter", "bengali-spell-checker", "build:dictionary"]);
  if (!wasmReady) runPnpm(["--filter", "bengali-spell-checker", "build:wasm"]);
}

/** @param {"chrome" | "firefox"} target */
function copyStatic(target) {
  const out = join(appRoot, "dist", target);
  mkdirSync(join(out, "dictionary"), { recursive: true });
  mkdirSync(join(out, "engine"), { recursive: true });
  for (const name of [...DICTIONARY, ...LICENSES]) {
    cpSync(join(packageRoot, "dictionary", name), join(out, "dictionary", name));
  }
  cpSync(join(packageRoot, "wasm/bengali_spell_checker_wasm_bg.wasm"), join(out, "engine/bengali_spell_checker_wasm_bg.wasm"));
  cpSync(join(repoRoot, "LICENSE"), join(out, "LICENSE"));
  cpSync(join(appRoot, "public"), out, { recursive: true });
  for (const file of ["popup/popup.html", "popup/popup.css", "options/options.html", "options/options.css", "shared/pages.css"]) {
    cpSync(join(appRoot, "src", file), join(out, file.split("/").pop()));
  }
  if (target === "chrome") cpSync(join(appRoot, "src/background/offscreen.html"), join(out, "offscreen.html"));
  writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest(target, version), null, 2)}\n`);
}

/** @param {"chrome" | "firefox"} target @returns {import("esbuild").Plugin} */
function engineRoute(target) {
  const file = join(appRoot, "src/background", target === "chrome" ? "route-offscreen.ts" : "route-local.ts");
  return {
    name: "engine-route",
    setup(build) {
      build.onResolve({ filter: /\/route\.ts$/ }, () => ({ path: file }));
    },
  };
}

/** @param {"chrome" | "firefox"} target @returns {import("esbuild").BuildOptions} */
function options(target) {
  const entryPoints = {
    background: join(appRoot, "src/background/index.ts"),
    content: join(appRoot, "src/content/index.ts"),
    popup: join(appRoot, "src/popup/popup.ts"),
    options: join(appRoot, "src/options/options.ts"),
    "engine/worker": join(appRoot, "src/engine/worker.ts"),
  };
  if (target === "chrome") entryPoints.offscreen = join(appRoot, "src/background/offscreen.ts");
  return {
    entryPoints,
    outdir: join(appRoot, "dist", target),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: target === "chrome" ? "chrome116" : "firefox140",
    // Readable output keeps store review simple; the dictionary dominates the package size anyway.
    minify: false,
    sourcemap: false,
    legalComments: "none",
    logLevel: "info",
    plugins: [engineRoute(target)],
  };
}

ensurePackageArtifacts();
for (const target of targets) {
  rmSync(join(appRoot, "dist", target), { recursive: true, force: true });
  copyStatic(target);
}
if (watch) {
  for (const target of targets) await (await esbuild.context(options(target))).watch();
} else {
  await Promise.all(targets.map((target) => esbuild.build(options(target))));
}
