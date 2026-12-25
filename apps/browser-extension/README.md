# Bengali Spell Checker for Chrome, Edge and Firefox

The browser extension runs the project's spell checking engine (Rust compiled to WebAssembly, with the full dictionary) on every website. Text is checked on your device and is never sent anywhere. The extension makes no network requests.

Misspelled Bengali words get a red wavy underline in text boxes, text fields and rich editors. Click or right-click a word, or press Ctrl+. (⌘. on macOS) with the caret in it, to see suggestions. From the menu you can replace the word, ignore it on this page, or add it to your dictionary. Strict mode is on by default: spellings that differ from the Bangla Academy standard get an orange underline. Turn it off in the popup to accept them.

The toolbar popup shows how many mistakes are on the current page. It has an on/off switch for the current site, a strict mode switch, a choice of Bengali or English for the extension's own text, and links to your dictionary and to https://bnspell.habibium.com. The extension's text is in Bengali by default.

## Install

Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/nnpoakadoihmnpnnnomhncmoojahdale), [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/mhfggockoillndmcnlleeemchpbedgnn) or [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/bengali-spell-checker/). It needs Chrome or Edge 116, or Firefox 140, or newer.

## Build from source

```sh
pnpm install
pnpm --filter browser-extension build      # dist/chrome and dist/firefox
pnpm --filter browser-extension zip        # zip files in dist/zip
```

The build compiles the dictionary and the WebAssembly module first if `packages/bengali-spell-checker` has not built them yet. That needs Rust with the `wasm32-unknown-unknown` target and `wasm-bindgen`; see [CONTRIBUTING.md](../../CONTRIBUTING.md#setup).

- Chrome or Edge: open `chrome://extensions` (or `edge://extensions`), turn on developer mode, choose "Load unpacked" and pick `dist/chrome`.
- Firefox: open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on" and pick `dist/firefox/manifest.json`. You can also run `pnpm exec web-ext run --source-dir dist/firefox` from this directory.

Each release tag builds both packages with `scripts/release-build.sh`, attaches them to the GitHub Release as `bnspell-chrome.zip` and `bnspell-firefox.zip`, and submits them to each store that has been set up. [PUBLISHING.md](PUBLISHING.md) has the store setup, and `store/` has the listing text, screenshots and privacy answers.

## Where it works

| Input | How the underline is drawn |
| --- | --- |
| `<textarea>` and `<input type="text">` / `type="search"` | A transparent copy of the text is laid over the field. It follows the field's font, padding, size, scroll position and clipping, and only the underlines show. |
| `contenteditable`, including rich editors | The CSS Custom Highlight API. The page's DOM is never changed. Firefox versions before 149 lack the API and get underlines drawn from range rectangles. |

Editors verified, with replacing and undo checked in each:

- Local test pages (automated, see Tests): plain textarea, text input, plain contenteditable, Lexical (the editor behind Facebook and WhatsApp Web), ProseMirror (the base of Tiptap), a React-controlled textarea and input, an editor in an open shadow root, and an `about:blank` iframe editor filled with `document.write` after load (how CKEditor 4 and TinyMCE build theirs).
- Live sites, checked by hand in Chromium with the extension loaded: the official Lexical playground, the Tiptap demo, the Quill playground, Bengali Wikipedia's VisualEditor and its wikitext source box.
- Firefox: the textarea and contenteditable flow, run automatically in Firefox 159.

Not covered:

- Google Docs, Sheets and Slides draw their text on a canvas, so no extension can underline words there. Google Forms uses ordinary fields and works.
- Fields that set `spellcheck="false"` are skipped, as the browser's own checker does. Most code editors (CodeMirror, Monaco) set it.
- Password, email, URL and number fields are skipped.
- Gmail, Facebook and WhatsApp Web need an account, so they were not tested live. They use plain contenteditable (Gmail) and Lexical (Facebook, WhatsApp), and both patterns pass the automated tests.
- Pages the browser protects, such as `chrome://` pages and the extension stores, do not run extensions.

## Permissions

| Permission | Browsers | Why |
| --- | --- | --- |
| Content script on `<all_urls>`, all frames | both | To check spelling as you type on any site, the script has to be on the page before you start typing. It reads only the fields you focus or type into. It sends text only to the extension's own engine, through `runtime.sendMessage`. It never makes network requests. In Chrome and Edge you can limit it to chosen sites, or to "on click", in the browser's site access menu. In Firefox, site access can be granted per site from the extensions panel. |
| `storage` | both | Saves your settings (strict mode, language, sites where it is off) and your personal dictionary in `storage.local`. Per-tab mistake counts for the badge are kept in `storage.session`, which is cleared when the browser closes. |
| `activeTab` | both | When the content script is not running in a tab (site access set to "on click", Firefox before access is granted, or tabs that were open before installing), clicking the toolbar icon lets the popup see that tab's address and offer "Run in this tab". This grant lasts for that one tab. |
| `scripting` | both | Used only by "Run in this tab", together with `activeTab`, to inject the content script into the current tab. |
| `offscreen` | Chrome and Edge | MV3 service workers cannot start a Web Worker and are stopped after 30 seconds idle. The engine runs in a worker inside an offscreen document, so the dictionary loads once instead of after every idle period. Firefox has no offscreen API and does not need one: its background page starts the same worker. |

The extension does not ask for `tabs`, `host_permissions`, `webRequest`, `contextMenus`, `clipboardRead`, `cookies` or any optional permission. The extension pages' content security policy is `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'`. `'wasm-unsafe-eval'` is required to compile the WebAssembly engine. `default-src 'self'` means the browser itself blocks any request from the extension pages or the engine worker to another origin. The Firefox manifest declares `data_collection_permissions: { required: ["none"] }`.

## How it works

```
page (content script, one per frame)            extension
------------------------------------            -------------------------------------------------
field adapter ── changed ranges ──► background ──► Chrome/Edge: offscreen document ─► engine worker
(textarea mirror or highlights)      (router,       Firefox: the background page itself ─► engine worker
      ▲                               badge,                                              (WASM + dictionary)
      └──── misspelling ranges ◄───── storage) ◄──────────────────────────────────────────┘
```

- The engine worker (`src/engine/worker.ts`) loads `bn_BD.*` and the WebAssembly module from the extension package. It starts on the first request, about 0.3 s, and uses about 35 MB. It stops after 10 idle minutes and starts again on the next request. Adding a word updates it in place. Removing a word gives it a fresh start.
- Content scripts never send a whole page. Each field keeps a coverage map of what has been checked, adapted from the web editor's `coverage.ts`. After an edit, only the words around the change are re-checked, after a 300 ms pause in typing, and never during IME composition. Unchecked text is sent in chunks of at most 8,000 characters, visible text first, and the rest is checked in the background so the mistake count covers the whole field.
- Textareas: edits are found by diffing the old and new value, using the caret position as a hint and block-wise native string comparison. Only the overlay lines an edit touched are rebuilt. A large overlay is built in small batches during idle time, so typing never waits for Bengali text shaping. The field's value is also polled, because pages often set `value` from script (a chat box clearing after send) and that fires no event.
- Contenteditable: a MutationObserver keeps a text model per top-level block, so typing in one paragraph re-reads one paragraph. Highlights are kept only for marks in and near the visible blocks, which keeps the highlight registry small for huge documents.
- Replacing goes through the page's own editing path: select the word, wait for the editor to see the selection, then `document.execCommand("insertText")`. That fires `beforeinput` and `input` like typing, so native undo, React state, Lexical and ProseMirror all stay consistent. Text is never written directly into the DOM. If an editor refuses the command, the extension tries a paste event, and then tells you the change did not apply.
- The menu and overlays live in shadow roots attached to the root element. The menu sits in the top layer (`popover="manual"`), so page stacking cannot hide it. Its buttons keep focus in your editor, and they act only on real (trusted) clicks.

## Development

```sh
pnpm --filter browser-extension build:chrome     # or build:firefox, or watch
pnpm --filter browser-extension typecheck
pnpm --filter browser-extension lint:firefox     # web-ext lint
pnpm --filter browser-extension test:unit
pnpm --filter browser-extension test:e2e         # needs: pnpm exec playwright install chromium firefox
pnpm --filter browser-extension store:shots      # retakes the store screenshots, the promo tile and the website picture
pnpm --filter browser-extension store:video      # records the promo videos into dist/video; needs ffmpeg
```

`scripts/build.mjs` bundles each entry with esbuild and writes a manifest per browser from `scripts/manifest.mjs`. The only source difference between the two builds is `src/background/route.ts`: the build points it at the offscreen route for Chrome and at the in-page engine for Firefox.

## Tests

- `test/core.test.ts`: the diff, the mark store, settings parsing, the personal dictionary and site keys.
- `test/strings.test.ts`: runs every Bengali string in the interface, the manifest description, the HTML pages, the store listing and the screenshot captions through the project's own spell checker, and fails on any flagged word.
- `test/store.test.ts`: the listing text against each store's length limits, and the metadata sent to Firefox Add-ons.
- `e2e/spellcheck.spec.ts`: Chromium with the unpacked extension in a persistent context. Covers typing, underlines, the menu (click, right-click, keyboard), replacing and undo for every editor above, React state, ignore, add and remove dictionary words across tabs, and the real toolbar popup (opened with `chrome.action.openPopup()` and driven over DevTools): count, badge, strict mode, language and the per-site switch.
- `e2e/large-paste.spec.ts`: pastes 300,000 characters through the real clipboard into a textarea and into a contenteditable. It then types 30 keys at 6× CPU slowdown, once with the site switched off and once with it on, and compares keydown-to-next-frame latency. It also waits until the badge count covers every mistake in the pasted text. Chrome's own editing takes about 0.7 s a key in a 2-million-character textarea at this slowdown with no extension at all, so the test uses a size the browser itself handles.
- `e2e/firefox.spec.ts`: installs `dist/firefox` as a temporary add-on in Playwright's Firefox over the remote debugging protocol, then checks the event-page engine, both underline styles, replacing and undo.

Set `SHOTS_DIR=/some/dir` to save screenshots while the end-to-end tests run.

## Known gaps

- Ignoring a word lasts until the page reloads. Adding to the dictionary lasts everywhere.
- The textarea overlay is drawn above page content with a very high z-index. It hides itself when something covers the middle of the field, but a menu covering only part of a field can still show underlines through it.
- Very large textareas (hundreds of thousands of characters) show their first underlines a few seconds after a paste, while the overlay is built in idle time. Fields over 5 million characters are not checked.
- On Firefox the background page, and with it the engine, stops after about 30 idle seconds. The next check starts it again (about 0.3 s).
- Cross-origin iframes get their own copy of the content script, and their mistakes are counted in the badge. Text inside closed shadow roots cannot be reached.
- Real-word errors (`তার` / `তাঁর`) are not detected; that is an engine limit shared with every other front end.
