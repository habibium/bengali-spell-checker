# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.0] - 2026-12-20

### Features
- **extension:** Release the browser extension and prepare the store listings ([17ead3e](https://github.com/habibium/bengali-spell-checker/commit/17ead3ee0274d9d0dba939d128446e4b11460dd5))
- **dictionary:** Accept fewer real misspellings ([857eb24](https://github.com/habibium/bengali-spell-checker/commit/857eb245babbd5064c71139dd9a6812dd850d709))
- Turn strict mode on by default everywhere ([7fb0259](https://github.com/habibium/bengali-spell-checker/commit/7fb0259ab2b39176a8ab1f4dc3f43be4d79b4f6a))

### Changed
- Strict mode is the default. API clients that omit `strict` now get widely used variants flagged; send `"strict": false` (or `?strict=false`) for the old behaviour. The CLI takes `--no-strict`, the npm package `{ strict: false }`, the crate `set_strict(false)`.

### Other
- Check the science benchmark against its Wikipedia sources ([a6378c7](https://github.com/habibium/bengali-spell-checker/commit/a6378c744109db4e9dbcc6fa27201d64b7d25b81))

## [0.3.0] - 2026-12-13

### Features
- **web:** Bilingual website with the editor inside it ([09d4003](https://github.com/habibium/bengali-spell-checker/commit/09d40033d19ff68196f520a027fa1b60ac14b152))
- **web:** Redesign the site with natural Bengali copy, Iconify icons and full SEO ([a3df818](https://github.com/habibium/bengali-spell-checker/commit/a3df81855ab66cdab034d99faa04d1062330cba5))
- **dictionary:** Export Hunspell, LibreOffice and word-list downloads ([698eb3f](https://github.com/habibium/bengali-spell-checker/commit/698eb3f67b49ae51ff2052a214d558760b478677))
- **extension:** Offline Bengali spell checking on every website ([6a127cc](https://github.com/habibium/bengali-spell-checker/commit/6a127ccf4e206ee381e78f4f1be19179ff9e821c))
- **dictionary:** Fewer false flags on science text, better Hunspell suggestions ([76db8ac](https://github.com/habibium/bengali-spell-checker/commit/76db8acb1121bf74c822fca61fdc24b22c3ffc36))

### Bug fixes
- **dictionary:** List Bengali vowel signs in Hunspell WORDCHARS ([9ccdae0](https://github.com/habibium/bengali-spell-checker/commit/9ccdae04b1a13374ba5a5aa736527f2270738713))

### Documentation
- Refresh the cover with a chemistry sentence and platform icons ([2c16179](https://github.com/habibium/bengali-spell-checker/commit/2c161791d31ebecd7735bb1ce2acc13b919ca333))
- Use the official VS Code, npm, Rust and OS logos on the cover ([bf79e3b](https://github.com/habibium/bengali-spell-checker/commit/bf79e3bbcce444f69a7d099126002b747f8e00bf))
- Aurora cover with the physics sentence and a wide README banner ([26e607f](https://github.com/habibium/bengali-spell-checker/commit/26e607f1c0e57f7a6d06b5f17991b2fad8a43c37))
- Draw a real aurora curtain with film grain behind the cover and banner ([b6e6620](https://github.com/habibium/bengali-spell-checker/commit/b6e6620317cd77a2aafc5eea51c83ba7c004a9a0))
- Drop the grain and the note line, fade the editor demo to 75% ([1c536fd](https://github.com/habibium/bengali-spell-checker/commit/1c536fdca30d5c1c5b726a701c692b11fbeefe38))
- Darken the left half behind the title and raise the demo to 85% opacity ([201698e](https://github.com/habibium/bengali-spell-checker/commit/201698e2194da412b9dac9be66c750da85ddcb8e))
- Raise the suggestion menu to 95% opacity ([3994659](https://github.com/habibium/bengali-spell-checker/commit/3994659e0039b380434083f16b2915a10a3395de))
- Add instructions for using Bengali text with Code Spell Checker ([a9acd49](https://github.com/habibium/bengali-spell-checker/commit/a9acd495430c13fc14ed04151eac5e2f23bf4755))
- **web:** Retake the editor guide screenshots against the redesign ([29e1330](https://github.com/habibium/bengali-spell-checker/commit/29e13300f546d8fdae6aa1f009cdff6326cc4a77))
- Plan for Bengali spell checking in native operating systems ([bb87d92](https://github.com/habibium/bengali-spell-checker/commit/bb87d92e0835486e68c208f598517ac663096226))

### Build and CI
- Reject commits that credit an AI tool as co-author ([f75a35f](https://github.com/habibium/bengali-spell-checker/commit/f75a35f3efde813cd6c3c9f3e40f33dd8d97e155))
- Deploy the web app and API to Dokploy over Tailscale after CI passes ([72b40a1](https://github.com/habibium/bengali-spell-checker/commit/72b40a1feecaa989b7a8224cd2c7c2c70743d98b))
- Install Playwright browsers for the extension e2e tests ([a513c9d](https://github.com/habibium/bengali-spell-checker/commit/a513c9d17b75908ff6dc1dfeae8e0fda87e9098f))
- **deploy:** Track the new Dokploy deployment by id ([d73e730](https://github.com/habibium/bengali-spell-checker/commit/d73e7307b97ec12117c70654e0fed14ae687e9b1))

### Other
- **extension:** Check the cleared textarea's underlines, not the whole page's ([4544fd1](https://github.com/habibium/bengali-spell-checker/commit/4544fd110f96db469f499043e75166f3bf5f8ee9))

## [0.2.0] - 2026-12-07

### Features
- Add the project icon ([a852d93](https://github.com/habibium/bengali-spell-checker/commit/a852d9382ac300a9bc3f2fe5fb1281ee01645137))
- Embed the dictionary in bnspell and bnspell-api ([04f6a3f](https://github.com/habibium/bengali-spell-checker/commit/04f6a3f255a7aa7bb21a9cbd2f75e5d48a5d3954))
- **web:** Make the editor easier to use ([efec4c3](https://github.com/habibium/bengali-spell-checker/commit/efec4c3ded903887fc653b29484855be5eb3e3ea))
- **api:** Harden the API for public use and serve OpenAPI docs ([5bd7e03](https://github.com/habibium/bengali-spell-checker/commit/5bd7e03fc28f31fb4db432307b58201c1c36b369))

### Documentation
- Add the GitHub social preview image ([e14083a](https://github.com/habibium/bengali-spell-checker/commit/e14083a3af177b15e1f247d3ef49306c51b7c189))
- Use বাংলা বানান যাচাই on the social preview ([8ee43de](https://github.com/habibium/bengali-spell-checker/commit/8ee43de38781315a6a2fc3b8f97a9c12089f2e3a))
- Add a cover image for the README and social preview ([aac59cc](https://github.com/habibium/bengali-spell-checker/commit/aac59cce67dab6bd496869806c6802268a3e36b1))
- **vscode:** Note the new icon in the 0.2.0 changelog ([679f6ee](https://github.com/habibium/bengali-spell-checker/commit/679f6eea7b98e45df94612abd34c6003f98c1103))

### Build and CI
- Publish crates through crates.io trusted publishing ([79a1e0f](https://github.com/habibium/bengali-spell-checker/commit/79a1e0f1e974850648e2da57e0d7771e67ae4aa3))

## [0.1.0] - 2026-12-06

First public beta. This version was not published before the `v0.1.0` tag.

### Added

- Rust crate `bengali-spell-checker`, a spellbook checker with the project's normalization, suggestions ranked by confusion sets and a Bengali Wikipedia frequency list, strict mode, removals, names, loanwords, and productive compounds.
- `bnspell` (`bnspell-cli`) with `check`, `suggest`, `eval`, and `corpus`.
- `bnspell-api`: `GET /health`, `GET /api/health`, `POST /api/check`, and `GET /api/suggest`. The server limits body size, text length, request time, and requests per client, and it shuts down on `SIGINT` and `SIGTERM`. Its Docker image builds the dictionary from a clean checkout.
- npm package `bengali-spell-checker` with Node and browser entry points, WebAssembly bindings, and the built dictionary.
- VS Code extension for the desktop and for VS Code for the Web, with diagnostics, quick fixes, a status-bar count, and strict mode.
- Web demo at https://bnspell.habibium.com: a full-screen editor with inline underlines and suggestions on click.
- An evaluation harness, and a dictionary built from Jacob Thomas's Bengali (Bangladesh) Hunspell word list plus the project's word lists.
- CI for Rust, WebAssembly, package tests, data checks, and eval.

### Security

- The HTTP API ignores `X-Forwarded-For` unless `BNSPELL_TRUSTED_PROXY` is set. When it is set, the client address is the rightmost forwarded entry.
