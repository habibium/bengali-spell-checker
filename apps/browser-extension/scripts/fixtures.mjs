import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

await esbuild.build({
  entryPoints: { rich: join(appRoot, "e2e/fixtures/rich.tsx") },
  outdir: join(appRoot, "e2e/.build"),
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome116",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
});
