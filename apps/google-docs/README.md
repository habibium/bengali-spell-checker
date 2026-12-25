# Bengali spell checker for Google Docs

A Google Docs editor add-on. It opens a sidebar that lists misspelled Bengali words and non-standard variants, shows each one in the document, and replaces it.

The check runs in a Web Worker in the user's browser, with the same WebAssembly engine and dictionary as the website. The add-on makes no requests to our servers or to anyone else's.

> This add-on has been tested against a stand-in for Google Docs, never in a real document. See [What has not been verified](#what-has-not-been-verified).

## Try it in a real document

You need a Google account and Node.js 20 or newer. This does not publish anything, and only you can use the result.

1. Turn on the Apps Script API at <https://script.google.com/home/usersettings>.
2. In `apps/google-docs`, sign in to [clasp](https://github.com/google/clasp), Google's command-line tool for Apps Script:

   ```sh
   pnpm dlx @google/clasp@3.4.1 login
   ```

   On a machine without a browser, add `--no-localhost`. It prints a link to open elsewhere and asks for the code you get back.

3. Create a new document with a script attached to it. The command prints links to both.

   ```sh
   pnpm dlx @google/clasp@3.4.1 create-script --type docs --title "Bengali Spell Checker" --rootDir dist
   ```

4. Build, then upload. Build after step 3, because `create-script` puts Google's empty starter files in `dist`.

   ```sh
   pnpm build
   pnpm dlx @google/clasp@3.4.1 push --force
   ```

5. Open the document and paste in some Bengali text with mistakes. Reload the page.
6. Choose **Extensions > Bengali Spell Checker > বানান যাচাই করুন**. The first time, Google asks for permission and warns that it has not verified the app. Choose **Advanced**, then continue. Choose the menu item again if the sidebar does not open by itself.

After changing the code, repeat step 4 and reopen the sidebar. `.clasp.json` holds your script's ID and is ignored by git.

**Without clasp:** in a document, choose **Extensions > Apps Script**. In **Project Settings**, turn on **Show "appsscript.json" manifest file in editor**. Run `pnpm build`, then copy each file from `dist` into a file of the same name. Paste `Code.js` into `Code.gs`, and add the others with **+ > HTML** (leave `.html` off the name). There are four engine files of 480 kB each.

### What to check

| Check | Expected |
| --- | --- |
| The sidebar opens and shows a count | The engine loaded. If it says "বানান যাচাই এখন কাজ করছে না।", open the browser console and note the error. |
| Close and reopen the sidebar | It opens faster, because the engine is cached. |
| Replace a word that is bold, coloured, linked or half bold | The formatting stays. |
| **ডকুমেন্টে দেখুন** on words in a table, header, footnote and second tab | The word is selected and scrolled into view. Note whether the keyboard focus stays in the sidebar. |
| Edit a sentence, then replace a word in it from the old list | Nothing wrong is replaced. The sidebar checks again if it has to. |
| Replace a word, then press Ctrl+Z in the document | The change is undone. |
| Replace a word in Suggesting mode | Note whether it becomes a suggestion or a direct edit. |
| A document of 50 pages or more | Note how long it takes. **Executions** in the Apps Script editor shows the time for `readTab`. |

If every call fails, sign in to only one Google account in that browser and try again. Apps Script sidebars are often reported to fail when several accounts are signed in.

## Develop

```sh
pnpm build       # writes dist/, which is the whole Apps Script project
pnpm test        # build, unit tests, then the sidebar in Chromium and Firefox
pnpm typecheck
pnpm measure     # timings for a 50-page document
pnpm shots       # rewrites screenshots/
```

`pnpm test` at the repository root runs these tests too, so CI runs them without a workflow change.

| Path | What it is |
| --- | --- |
| `src/server` | Apps Script code: reads the document, selects and replaces words, stores settings |
| `src/client` | The sidebar |
| `src/worker` | The engine's Web Worker |
| `src/shared` | Types for `google.script.run` and the text logic both sides use |
| `test/fake` | An in-memory `DocumentApp` and an Apps Script runner that executes the built `Code.js` |
| `e2e/host.ts` | A page that nests frames the way Google does, with Google's sandbox attributes |

### Never replacing the wrong text

A person can edit the document between the scan and a click, so each replacement has to prove it has the right word:

- The scan takes a fingerprint of all the text in each section (body, header, footer, footnotes) of each tab.
- If the fingerprint still matches, the word's position is trusted, and the word and 30 characters on each side are compared before the edit.
- If it does not match, the word is looked up by those surroundings. It is replaced only if they appeared exactly once at the scan and appear exactly once now.
- Otherwise nothing is changed. The sidebar says so and checks the document again.

Only the letters that differ are edited, so the rest of the word keeps its own formatting. New letters take the formatting of the first letter they replace.

### No highlighting in the document

Google Docs has no temporary marks for add-ons. A highlight would be a real background colour: collaborators would see it, it would enter the version history, and it would stay behind if the browser closed before the add-on removed it. The sidebar selects the word instead, which leaves nothing in the document.

## Why an add-on

Checked on 2026-12-22.

**A browser extension has no supported way to underline in Google Docs.** Docs draws text on a canvas, and Google [recommends Workspace add-ons instead](https://workspaceupdates.googleblog.com/2021/05/Google-Docs-Canvas-Based-Rendering-Update.html). Checkers such as Grammarly and LanguageTool [are said to use](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/dLnxATEOcqg) "annotated canvas", a mode with no public documentation. Developers report that it works for other users only after Google adds the extension to a list, and that [the request form](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/OP03CIUfews) [gets no answer](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/dLnxATEOcqg). An extension could also borrow another extension's ID or read the screen reader output. Both could break at any time, so we do neither.

**The add-on platform allows what we need:**

| Question | Answer | Source |
| --- | --- | --- |
| Can the sidebar run WebAssembly and Web Workers? | Yes in a live Apps Script web app, which uses the same `userCodeAppPanel` frames. They have no Content-Security-Policy header. `WebAssembly.instantiate`, a worker from a blob URL, WebAssembly inside it, `DecompressionStream`, IndexedDB and the Cache API all worked. | Our own test on public pages; Google documents only the [sandbox attributes](https://developers.google.com/apps-script/guides/html/restrictions) |
| Where does the 6 MB dictionary live? | Inside the add-on. With the engine it is 1.44 MB as gzip and 1.92 MB as base64 text. Nothing is hosted, so there is no CORS header, CDN or version mismatch to manage. | `pnpm build` |
| Is that too big for a project? | Google publishes no limit. One developer measured [10 MB](https://groups.google.com/g/google-apps-script-community/c/Qfx3zFXCfn4) in 2019. | Community test |
| What limits `google.script.run`? | [Plain values only, 10 calls at a time](https://developers.google.com/apps-script/guides/html/communication), and [6 minutes per call](https://developers.google.com/apps-script/guides/services/quotas). The sidebar reads one tab per call. | Google |
| Which permissions? | `documents.currentonly` and `script.container.ui`. Neither is restricted, so there is no security assessment. Google's own tool lists the first as [non-sensitive](https://github.com/googleworkspace/developer-tools/blob/main/packages/vscode-extension/src/scopes.ts). Other add-on developers report that the Cloud console marks the second as [sensitive](https://github.com/rsc-media/gdoc-a11y/blob/main/docs/publishing-guide.md), which means a verification review. | Google; developer reports |

## Limits

- It checks when the sidebar opens or on request, not while typing. Docs gives add-ons no typing event.
- It skips tables of contents, equations, drawings, comments and smart chips.
- It reads the main header and footer of each tab. A different first-page header is not read.
- A word with an image or footnote mark in the middle of it is checked as two words.
- Settings and the personal dictionary are stored with [Properties Service](https://developers.google.com/apps-script/guides/properties) in the user's Google account, up to 500 kB.

## What has not been verified

Everything in [What to check](#what-to-check), and these in particular:

- that a sidebar's frame behaves like the web app frames we tested;
- that Google accepts a 2 MB project, and that `getContent()` returns the engine files unchanged (a SHA-256 check stops the add-on if not);
- how long a real 50-page document takes to read. Our test document needs about 7,700 DocumentApp calls, and Google does not publish how long each takes.

## Publishing on the Workspace Marketplace

Google's guide is [here](https://developers.google.com/workspace/marketplace/how-to-publish). An individual can publish.

1. Create a standalone script (`create-script --type standalone`), push, and make a version. Test it with [**Deploy > Test deployments**](https://developers.google.com/workspace/add-ons/how-tos/testing-editor-addons) in both the installed and enabled states.
2. Create a standard Google Cloud project and connect the script to it.
3. Set up the OAuth consent screen: name, support email, home page, privacy policy. Verify the website's domain in Search Console. Set the user type to External and publish it.
4. Submit the two scopes for [verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification). A sensitive scope needs a written reason and an unlisted YouTube video of the consent screen and the add-on in use. Google says this can take up to 10 days. Until then, users see a warning and at most 100 new users can sign in.
5. Enable the [Marketplace SDK](https://developers.google.com/workspace/marketplace/enable-configure-sdk). Choose Editor add-on and enter the script ID and version. Visibility cannot be changed between public and private later. You must also say whether you are a trader; a trader's address is required.
6. Fill in the [store listing](https://developers.google.com/workspace/marketplace/create-listing): icons at 32 and 128 px, a 220×140 banner, at least one screenshot (1280×800 is best), and links for terms of service, privacy policy and support.
7. Submit for [review](https://developers.google.com/workspace/marketplace/about-app-review), which takes several days.

The review asks add-ons to use Google's [CSS package](https://developers.google.com/workspace/add-ons/guides/css). We do not: it removes the focus outline from buttons and would add a request to Google's servers. The sidebar follows the rest of the guide, including one blue main button at a time and a 300 px width. If a reviewer objects, this is the first thing to change.

## License

GPL-3.0-only. `dist/Licenses.html` carries the notices for the bundled dictionary.
