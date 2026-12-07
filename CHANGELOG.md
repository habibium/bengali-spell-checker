# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
