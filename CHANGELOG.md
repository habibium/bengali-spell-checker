# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
