# Bengali Spell Checker

The website at https://bnspell.habibium.com, with the editor inside it. English pages are at `/`, Bengali pages under `/bn/`; `public/_redirects` handles the old `/en/` addresses. The editor (`/editor/`, `/bn/editor/`) checks spelling in the browser: the dictionary and the WebAssembly checker stay on the device, and nothing is sent to a server.

## Layout

Astro builds every page to static HTML. The editor is a React island loaded with `client:only`, so it has no server-rendered markup; its spell checker runs in a Web Worker (`src/worker/spell.worker.ts`) that fetches the dictionary from `/bn_BD/`.

| Path | What it contains |
| --- | --- |
| `src/pages/[...lang]/` | One file per page. `getStaticPaths` builds each in English at the root and in Bengali under `/bn/`. |
| `src/pages/404.astro`, `src/pages/bn/404.astro` | Not-found pages. Cloudflare serves the nearest `404.html`, so `build` moves the Bengali one to `dist/bn/404.html`. |
| `src/pages/bn/*.astro`, `src/layouts/Article.astro` | Pages about spelling, in Bengali only. `src/site/i18n.ts` lists them, and `spellings.test.ts` checks every word pair in `src/site/spellings.ts` against the engine. |
| `src/pages/bangla-banan-check.astro` | The home page in Bengali written with Latin letters (`bn-Latn`). |
| `astro.config.ts` | Site settings, including the sitemap (`/sitemap-index.xml`) with `hreflang` alternates. |
| `wrangler.jsonc`, `public/_headers`, `public/_redirects` | Cloudflare hosting: routes, caching, security headers and redirects. |
| `edge/worker.ts` | The only server code: `/count` and byte ranges for the films. |
| `src/site/i18n.ts` | Page slugs, URLs and the shared header and footer text. |
| `src/editor/strings.ts` | Editor text in both languages. |
| `src/assets/shots/` | Guide screenshots. `bn/` and `en/` come from `pnpm screenshots`, except `extension-menu.png`, which the browser extension's `store:shots` writes; `any/` (VS Code) from `scripts/vscode-shots.ts`. |

Typing cost does not grow with the document. Spell marks live in a CodeMirror state field that is mapped through each edit, the word count is updated from the text around each edit (`src/editor/wordcount.ts`), and the checker reads only the slice it checks. Drafts longer than 1,000,000 characters are not kept in `localStorage`; the editor says so and points to Save.

## Editor

CodeMirror 6 (`@codemirror/state`, `view` and `commands`). A Monaco build of this page was not made. The notes below are from one headless Chromium session (Playwright 1.65.2) on 5 December 2026, with `state` 6.7.6, `view` 6.44.2, `commands` 6.11.2 and `lint` 6.9.8 (since removed), using Noto Sans Bengali and the sample `ক্ষ্ম স্ত্র ন্ত্র র‍্যাব জ্ঞ ৎ`.

Cursor and selection. Grapheme boundaries in that sample are offsets 0, 5, 6, 11, 12, 17, 18, 23, 24, 25, 28, 29. CodeMirror arrow keys land on those boundaries. Shift+Right from the start selects `ক্ষ্ম`, and the caret stays within 3px of that cluster's right edge (`e2e/spellcheck.spec.ts`). Monaco 0.58 does not. From the start of `ক্ষ্ম` its ArrowRight offsets were 0, 2, 4, 5, 6, 8, 10, 11, so the caret steps inside the conjunct. Shift+Right selects `ক্` (ক plus hasant), not `ক্ষ্ম`. At model column 3 the painted caret was still `left: 0` on a single span for the whole line, 21px short of the cluster's right edge.

Bundle. Minifying those four CodeMirror packages together produces 299,227 bytes (97,717 gzip). The built page script, which also includes React, was 542 kB (173 kB gzip). `monaco.editor.create` in `monaco-editor` 0.58 fetched 1,329,380 bytes gzip: `editor.main.js` is a 1,237-byte stub, and the editor chunk, CSS, and workers make up the rest. Joiner characters already in the document (ZWJ) were kept by both.

IME. Headless Chromium has no Bengali input method, so composition was not measured. Spellcheck waits while CodeMirror's `view.composing` is set and runs again on `compositionend`.

## Run

From the repository root:

```bash
pnpm install
pnpm --filter web dev
```

`dev` and `build` compile the dictionary and the WebAssembly module first. Those outputs are gitignored.

```bash
pnpm --filter web build
pnpm --filter web preview
```

To refresh the editor guide screenshots, build, start `preview`, then run `pnpm --filter web screenshots http://127.0.0.1:4321`.

## Checks

```bash
pnpm --filter web typecheck
pnpm --filter web test:unit
pnpm --filter web build
pnpm --filter web test:e2e
```

`e2e/server-gone.spec.ts` also runs in Firefox and WebKit. Where Playwright does not support WebKit, add `--project=chromium --project=firefox`.

`e2e/large-paste.spec.ts` pastes 2,000,000 characters with Chromium's CPU slowed down 6x and fails if typing latency goes over 100 ms at p95 or 200 ms at worst.

## Hosting

The site is on Cloudflare Workers static assets, deployed by `.github/workflows/deploy.yml` (see [RELEASING.md](../../RELEASING.md)). Requests for files never run the Worker, so they are free and unlimited. Only `/count` and the films do, and those stop when the free plan's 100,000 Worker requests a day run out. `pnpm --filter web preview` serves `dist` the same way locally, and the browser tests run against it.

To try a branch on a real address without touching the live site:

```bash
pnpm --filter web build
pnpm --filter web exec wrangler deploy --env preview
```

## Offline

The first visit saves the whole site except the films: about 2.3 MB compressed for the pages, editor and dictionary, then 2 MB of pictures. `offline/sw.ts` is the service worker, and `scripts/build-sw.ts` adds the list of files and their hashes at the end of `build`. The editor page starts saving once its dictionary has loaded. With Data Saver on, only the editor pages save it, without the pictures.

Pages always come from the network when it answers within three seconds, so a deploy reaches everyone at once. A new build downloads only the files that changed and replaces the saved copy once every tab of the old one is closed. The dictionary's addresses carry their hash, so an engine never loads another build's dictionary.

Never delete `sw.js` to turn this off, because browsers would keep the old one. Ship one that empties the `site` cache and calls `registration.unregister()`.

The editor can be installed as an app. `public/app-*.webmanifest` describe it, `src/site/install.ts` knows how each browser installs it, and `pnpm --filter web app-shots` retakes its screenshots from a running `preview`.

## Visit counts

`src/site/count.ts` reports page views, editor starts and install link clicks to `/count`. The Worker adds the country and the kind of browser, system and device, and stores that in Workers Analytics Engine for three months. No cookie, ID, IP address or typed text is stored; the privacy page says so, and changes here must keep it true.

A visit's source is the `from` tag in its link, or the referring site when there is none. Tag links you post, such as `https://bnspell.habibium.com/bn/?from=facebook-page`. Tags are lowercase letters, digits and hyphens.

```bash
CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... pnpm --filter web visits --days=7
```

The token needs Account Analytics Read. `--preview` reads the preview deployment's counts.

## Docker

For hosting the site elsewhere. The image builds the dictionary, the WebAssembly module, and the page, then serves the files with nginx. Build it from the repository root so the Rust crate and the dictionary sources are in the context:

```bash
docker build -f apps/web/Dockerfile .
```

The container listens on port 80. Files under `/assets/` are hashed and cached for a year; HTML, the sitemap and the dictionary are revalidated on every load. A path without its trailing slash gets a 301 to the slash form, and a missing page gets the 404 page in the language of its path. `.wasm` is served as `application/wasm`, with gzip and brotli. Visits are not counted there.
