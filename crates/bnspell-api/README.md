# bnspell-api

HTTP API for the Bengali spell checker. Routes match `apps/api`: `GET /api/health`, `POST /api/check`, and `GET /api/suggest`.

From the repository root, after the dictionary exists (`pnpm --filter bengali-spell-checker build:dictionary`):

```sh
cargo run -p bnspell-api
```

`PORT` defaults to 8787 and `HOST` to `0.0.0.0`. `BNSPELL_DICT` overrides the dictionary directory; otherwise the server walks up to the workspace root and uses `packages/bengali-spell-checker/dictionary`.

Image, from the repository root:

```sh
docker build -f crates/bnspell-api/Dockerfile -t bnspell-api .
docker run --rm -p 8787:8787 bnspell-api
```

The image copies `bn_BD.aff` and `bn_BD.dic` and sets `BNSPELL_DICT` to that directory.
