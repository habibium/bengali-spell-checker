// npm 12 ignores publishConfig.exports. Rewrite the manifest for the pack, then put the source entries back.
import { copyFile, readFile, unlink, writeFile } from "node:fs/promises";

const pkgUrl = new URL("../package.json", import.meta.url);
const backupUrl = new URL("../.package.publish.json", import.meta.url);
const mode = process.argv[2];

const distExports = {
  ".": {
    browser: {
      types: "./dist/browser.d.ts",
      default: "./dist/browser.js",
    },
    default: {
      types: "./dist/index.d.ts",
      default: "./dist/index.js",
    },
  },
  "./node": {
    types: "./dist/node.d.ts",
    default: "./dist/node.js",
  },
  "./dictionary/*": "./dictionary/*",
};

if (mode === "apply") {
  try {
    await readFile(backupUrl);
  } catch (error) {
    if (error && error.code === "ENOENT") await copyFile(pkgUrl, backupUrl);
    else throw error;
  }
  const pkg = JSON.parse(await readFile(pkgUrl, "utf8"));
  pkg.main = "./dist/index.js";
  pkg.types = "./dist/index.d.ts";
  pkg.exports = distExports;
  await writeFile(pkgUrl, `${JSON.stringify(pkg, null, 2)}\n`);
} else if (mode === "restore") {
  try {
    await copyFile(backupUrl, pkgUrl);
  } catch (error) {
    if (error && error.code === "ENOENT") process.exit(0);
    throw error;
  }
  await unlink(backupUrl);
} else {
  process.stderr.write("usage: publish-exports.mjs apply|restore\n");
  process.exit(1);
}
