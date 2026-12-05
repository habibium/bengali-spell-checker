# Bengali Spell Checker

A static page for checking Bengali spelling in the browser. The dictionary and the WebAssembly checker stay on the device. Nothing is sent to a server.

## Editor

CodeMirror 6 (`@codemirror/state` 6.7.6, `view` 6.44.2, `commands` 6.11.2, `lint` 6.9.8). A Monaco build of this page was not made. The notes below are from one headless Chromium session (Playwright 1.65.2) on 5 December 2026, using Noto Sans Bengali and the sample `ক্ষ্ম স্ত্র ন্ত্র র‍্যাব জ্ঞ ৎ`.

Cursor and selection. Grapheme boundaries in that sample are offsets 0, 5, 6, 11, 12, 17, 18, 23, 24, 25, 28, 29. CodeMirror arrow keys land on those boundaries. Shift+Right from the start selects `ক্ষ্ম`, and the caret stays within 3px of that cluster's right edge (`e2e/spellcheck.spec.ts`). Monaco 0.58 does not. From the start of `ক্ষ্ম` its ArrowRight offsets were 0, 2, 4, 5, 6, 8, 10, 11, so the caret steps inside the conjunct. Shift+Right selects `ক্` (ক plus hasant), not `ক্ষ্ম`. At model column 3 the painted caret was still `left: 0` on a single span for the whole line, 21px short of the cluster's right edge.

Bundle. Minifying those four CodeMirror packages together produces 299,227 bytes (97,717 gzip). The built page script, which also includes React, is 542 kB (173 kB gzip). `monaco.editor.create` in `monaco-editor` 0.58 fetched 1,329,380 bytes gzip: `editor.main.js` is a 1,237-byte stub, and the editor chunk, CSS, and workers make up the rest. Joiner characters already in the document (ZWJ) were kept by both.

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

## Checks

```bash
pnpm --filter web typecheck
pnpm --filter web test:unit
pnpm --filter web build
pnpm --filter web test:e2e
```

## Docker

The image builds the dictionary, the WebAssembly module, and the page, then serves the files with nginx. Build it from the repository root so the Rust crate and the dictionary sources are in the context:

```bash
docker build -f apps/web/Dockerfile .
```

The container listens on port 80. Hashed files are cached for a year. `index.html` is not cached. `.wasm` is served as `application/wasm`, with gzip and brotli.
