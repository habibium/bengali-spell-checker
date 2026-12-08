import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@astrojs/react";
import { defineConfig } from "astro/config";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const checkerPackage = JSON.parse(
  readFileSync(new URL("../../packages/bengali-spell-checker/package.json", import.meta.url), "utf8"),
) as { version: string };

export default defineConfig({
  site: "https://bnspell.habibium.com",
  trailingSlash: "always",
  // nginx caches /assets/ as immutable, so every hashed file must land there.
  build: { format: "directory", assets: "assets" },
  integrations: [react()],
  vite: {
    define: {
      __CHECKER_VERSION__: JSON.stringify(checkerPackage.version),
    },
    server: {
      fs: { allow: [repoRoot] },
    },
    worker: { format: "es" },
    build: { target: "es2022" },
    optimizeDeps: {
      exclude: ["bengali-spell-checker"],
    },
  },
});
