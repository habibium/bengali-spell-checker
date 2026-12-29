import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import icon from "astro-icon";
import { defineConfig } from "astro/config";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const checkerPackage = JSON.parse(
  readFileSync(new URL("../../packages/bengali-spell-checker/package.json", import.meta.url), "utf8"),
) as { version: string };

const dictionary = new URL("./public/bn_BD/", import.meta.url);
const dictionaryHashes = Object.fromEntries(
  readdirSync(dictionary).map((name) => [
    name,
    createHash("sha256").update(readFileSync(new URL(name, dictionary))).digest("hex").slice(0, 8),
  ]),
);

export default defineConfig({
  site: "https://bnspell.habibium.com",
  trailingSlash: "always",
  // public/_headers caches /assets/ as immutable, so every hashed file must land there.
  build: { format: "directory", assets: "assets" },
  i18n: {
    defaultLocale: "en",
    locales: ["en", "bn"],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  integrations: [
    react(),
    icon(),
    sitemap({
      i18n: {
        defaultLocale: "en",
        locales: {
          bn: "bn",
          en: "en",
        },
      },
      filter: (page) => !page.includes("/404"),
      serialize(item) {
        const parsed = new URL(item.url);
        const path = parsed.pathname.startsWith("/bn/") ? parsed.pathname.slice(3) : parsed.pathname;
        const enUrl = new URL(path, parsed.origin).href;
        const bnUrl = new URL(`/bn${path}`, parsed.origin).href;
        item.links = [
          { lang: "en", url: enUrl },
          { lang: "bn", url: bnUrl },
          { lang: "x-default", url: enUrl },
        ];
        return item;
      },
    }),
  ],
  vite: {
    define: {
      __CHECKER_VERSION__: JSON.stringify(checkerPackage.version),
      __DICTIONARY_HASHES__: JSON.stringify(dictionaryHashes),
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
