import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import icon from "astro-icon";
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
  i18n: {
    defaultLocale: "bn",
    locales: ["bn", "en"],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  integrations: [
    react(),
    icon(),
    sitemap({
      i18n: {
        defaultLocale: "bn",
        locales: {
          bn: "bn",
          en: "en",
        },
      },
      filter: (page) => !page.includes("/404"),
      serialize(item) {
        const parsed = new URL(item.url);
        const bnPath = parsed.pathname.startsWith("/en/")
          ? parsed.pathname.slice(3) || "/"
          : parsed.pathname;
        const bnUrl = new URL(bnPath, parsed.origin).href;
        const enUrl = new URL(bnPath === "/" ? "/en/" : `/en${bnPath}`, parsed.origin).href;
        item.links = [
          { lang: "bn", url: bnUrl },
          { lang: "en", url: enUrl },
          { lang: "x-default", url: bnUrl },
        ];
        return item;
      },
    }),
  ],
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
