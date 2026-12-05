import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// The polyfill fetches its CSS through import.meta.resolve, which the bundler does not emit.
function switchStyles(): Plugin {
  return {
    name: "switch-styles",
    enforce: "pre",
    transform(code, id) {
      if (!id.includes("input-switch-polyfill.js")) return null;
      const next = code.replace(
        "import.meta.resolve('./input-switch-polyfill.css')",
        "new URL('./input-switch-polyfill.css', import.meta.url).href",
      );
      return next === code ? null : next;
    },
  };
}

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const checkerPackage = JSON.parse(
  readFileSync(new URL("../../packages/bengali-spell-checker/package.json", import.meta.url), "utf8"),
) as { version: string };

export default defineConfig({
  plugins: [react(), switchStyles()],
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
});
