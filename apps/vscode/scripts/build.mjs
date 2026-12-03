import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(appRoot, "../..");
const packageRoot = join(repoRoot, "packages/bengali-spell-checker");
const dist = join(appRoot, "dist");

function runPnpm(args) {
  const result = spawnSync("pnpm", args, { cwd: repoRoot, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status === null ? 1 : result.status);
}

function ensurePackageArtifacts() {
  const dictionaryReady =
    existsSync(join(packageRoot, "dictionary/bn_BD.aff")) && existsSync(join(packageRoot, "dictionary/bn_BD.dic"));
  const wasmReady =
    existsSync(join(packageRoot, "wasm/bengali_spell_checker_wasm_bg.wasm")) &&
    existsSync(join(packageRoot, "wasm/bengali_spell_checker_wasm.js"));
  if (!dictionaryReady) runPnpm(["--filter", "bengali-spell-checker", "build:dictionary"]);
  if (!wasmReady) runPnpm(["--filter", "bengali-spell-checker", "build:wasm"]);
}

function copyAssets() {
  mkdirSync(dist, { recursive: true });
  cpSync(
    join(packageRoot, "wasm/bengali_spell_checker_wasm_bg.wasm"),
    join(dist, "bengali_spell_checker_wasm_bg.wasm"),
  );
  cpSync(join(packageRoot, "dictionary/bn_BD.aff"), join(dist, "bn_BD.aff"));
  cpSync(join(packageRoot, "dictionary/bn_BD.dic"), join(dist, "bn_BD.dic"));
  for (const name of ["bn_BD.freq", "bn_BD.variants", "bn_BD.removals", "bn_BD.names", "bn_BD.compounds"]) {
    const source = join(packageRoot, "dictionary", name);
    const dest = join(dist, name);
    if (existsSync(source)) cpSync(source, dest);
    else rmSync(dest, { force: true });
  }
}

const shared = {
  bundle: true,
  external: ["vscode"],
  sourcemap: false,
  logLevel: "info",
  entryPoints: [join(appRoot, "src/extension.ts")],
  // Pass wasm bytes ourselves. The package's Node entry reads `import.meta.url`, which a CJS bundle cannot.
  alias: {
    "bengali-spell-checker": join(packageRoot, "src/browser.ts"),
  },
};

/** @type {import("esbuild").BuildOptions} */
const nodeBuild = {
  ...shared,
  outfile: join(dist, "extension.js"),
  platform: "node",
  format: "cjs",
  target: "node20",
};

/** @type {import("esbuild").BuildOptions} */
const webBuild = {
  ...shared,
  outfile: join(dist, "extension.web.js"),
  platform: "browser",
  format: "cjs",
  target: "es2022",
  conditions: ["browser", "import", "default"],
  mainFields: ["browser", "module", "main"],
};

const watch = process.argv.includes("--watch");
ensurePackageArtifacts();
copyAssets();
if (watch) {
  const nodeContext = await esbuild.context(nodeBuild);
  const webContext = await esbuild.context(webBuild);
  await Promise.all([nodeContext.watch(), webContext.watch()]);
} else {
  await Promise.all([esbuild.build(nodeBuild), esbuild.build(webBuild)]);
}
