# bnspell-api

HTTP API for the Bengali spell checker. Routes: `GET /api/health`, `POST /api/check`, and `GET /api/suggest`.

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

The image copies `bn_BD.aff`, `bn_BD.dic`, `bn_BD.freq`, `bn_BD.variants`, `bn_BD.removals`, `bn_BD.names`, and `bn_BD.compounds`, and sets `BNSPELL_DICT` to that directory.

`POST /api/check` takes JSON. `text` is a string, at most 100000 UTF-16 code units. `suggestions` is an optional boolean and defaults to true. `strict` is an optional boolean and defaults to false. When `strict` is true, a widely used variant is a misspelling and the Bangla Academy form is the first suggestion. `limit` is an optional integer from 1 to 20 and defaults to 5. A field with the wrong JSON type is rejected.

`GET /api/suggest` takes `word`. `limit` is the same integer as on `/api/check`. `strict` is the query value `true` or `false` and defaults to false. Any other `strict` value is rejected.
