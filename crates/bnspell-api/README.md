# bnspell-api

HTTP API for the Bengali spell checker. The process loads the dictionary, then serves `POST /api/check`, `GET /api/suggest`, the health probes `GET /health` and `GET /api/health`, an OpenAPI 3.1 document at `GET /openapi.json`, and an interactive reference at `GET /docs`. `SIGINT` and `SIGTERM` stop the server after in-flight requests finish.

From a clone:

```sh
cargo run -p bnspell-api
```

`cargo install bnspell-api` installs the same binary. The binary embeds the dictionary. Set `BNSPELL_DICT` to load a directory instead, for example `dictionary/` from the npm package `bengali-spell-checker` or `packages/bengali-spell-checker/dictionary` from a repository build.

## Public API

A free instance runs at **https://bnspell-api.habibium.com**. The reference, with a "Try it" panel, is at https://bnspell-api.habibium.com/docs and the OpenAPI document at https://bnspell-api.habibium.com/openapi.json. Any website can call it from the browser; CORS allows every origin, without credentials.

```sh
curl -s -H 'content-type: application/json' \
  --data '{"text":"ঢাকা শহরে বাংলাদেস।","limit":5}' \
  https://bnspell-api.habibium.com/api/check
```

```json
{"misspellings":[{"word":"বাংলাদেস","start":10,"end":18,"suggestions":["বাংলাদেশ","বাংলাদের"]}]}
```

```sh
curl -s -G --data-urlencode 'word=জানুয়ারী' \
  https://bnspell-api.habibium.com/api/suggest
```

```json
{"word":"জানুয়ারী","correct":false,"suggestions":["জানুয়ারি"]}
```

It runs on one small server, so it has limits. A client is one IPv4 address or one IPv6 /64.

| Limit | Public instance |
| --- | --- |
| Requests per minute, per client | 30 |
| Requests per 24 hours, per client | 3000, counted from the client's first request |
| Requests in flight at once, per client | 1 |
| `text` on `/api/check` | 20000 UTF-16 code units |
| Time per request | 10 seconds |

`/docs` shows the limits the server you are looking at actually uses. Health checks, `/docs`, and `/openapi.json` are not counted.

Please keep it fair: check text when the user pauses rather than on every keystroke, send `"suggestions": false` when you only need the underlines (suggestions cost far more CPU than the check), call `/api/suggest` for the word the user clicks, and back off when you get a 429 or 503. Don't use the public instance for bulk or batch jobs. For heavier use, run your own copy (see [Docker](#docker)); it has the same API and no limits beyond the ones you set. A paid tier with API keys may come later if traffic outgrows the server.

### Rate-limit headers

Every metered response, including a 429, carries the two fields from [draft-ietf-httpapi-ratelimit-headers-12](https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/):

```http
RateLimit-Policy: "burst";q=30;w=60, "daily";q=3000;w=86400
RateLimit: "burst";a=29;w=60, "daily";a=2999;w=86400
```

`RateLimit-Policy` lists each quota: `q` requests per `w` seconds. `RateLimit` says what is left: `a` requests available, and `w` seconds until that window resets. A 429 or 503 also has `Retry-After` in seconds; wait at least that long. Browser code can read all three, because CORS exposes them.

The draft has renamed its parameters between versions (the older `RateLimit-Limit`, `RateLimit-Remaining`, and `RateLimit-Reset` fields were dropped in -07). This API follows -12 because it can describe the per-minute and the daily quota in one field. If you only need to know when to retry, read `Retry-After`.

## Endpoints

`GET /docs` is the [Scalar](https://github.com/scalar/scalar) reference for the document at `GET /openapi.json`. The document is generated from the handlers and the running configuration, so it lists this server's limits and `servers` URL (`BNSPELL_PUBLIC_URL`, or `/` when unset). The page loads `@scalar/api-reference` 1.87.0 from jsDelivr with a subresource integrity hash.

`GET /health` and `GET /api/health` return `{"ready": true}` once the process is listening. The dictionary is loaded before the socket opens, so a successful response means the checker is ready.

`POST /api/check` takes JSON:

| Field | Type | |
| --- | --- | --- |
| `text` | string, required | At most `BNSPELL_MAX_TEXT_LENGTH` UTF-16 code units (default 100000). Longer text is `413` with `{"error":"text must be at most 100000 characters"}`. |
| `suggestions` | boolean, optional | Defaults to `true`. |
| `strict` | boolean, optional | Defaults to `true`: a widely used variant is a misspelling and the Bangla Academy form is the first suggestion. `false` accepts those variants. |
| `limit` | integer, optional | From 1 to 20. Defaults to 5. |

A field with the wrong JSON type is `400`. The body is JSON:

```json
{ "misspellings": [{ "word": "বাংলাদেস", "start": 5, "end": 13, "suggestions": ["বাংলাদেশ", "বাংলাদের"] }] }
```

`start` and `end` are UTF-16 code unit offsets into `text`, the same indexes JavaScript uses. `suggestions` is omitted when the request set `"suggestions": false`. A word misspelled several times appears once per occurrence; its suggestions are computed once.

`GET /api/suggest` takes `word` (required, at most 1000 UTF-16 code units). A longer word is `422` with `{"error":"word must be at most 1000 characters"}`. `limit` is the same integer as on `/api/check`. `strict` is the query value `true` or `false` and defaults to `true`. Any other `strict` value is `400`.

```json
{ "word": "বাংলাদেস", "correct": false, "suggestions": ["বাংলাদেশ", "বাংলাদের"] }
```

Every error body is `{"error": "..."}`.

| Status | When |
| --- | --- |
| 400 | The JSON or a field is invalid. |
| 408 | `{"error":"request timed out"}`: the request ran past `BNSPELL_REQUEST_TIMEOUT_SECS`. The checker stops computing suggestions at that point, so a slow request does not keep using CPU after the client gets its answer. |
| 413 | The body is larger than `BNSPELL_MAX_BODY_BYTES`, or `text` is longer than `BNSPELL_MAX_TEXT_LENGTH`. |
| 422 | `word` is longer than 1000 UTF-16 code units. |
| 429 | A per-client limit: `rate limit exceeded` (the short window), `daily quota exceeded`, or `too many concurrent requests`. Sends `Retry-After` and the rate-limit headers. |
| 503 | `{"error":"server busy"}`: every slot for spell-checking work stayed taken for `BNSPELL_QUEUE_TIMEOUT_MS`. Sends `Retry-After: 1`. |

## Limits

Three layers keep a few clients from using up the machine:

- **Per client**: a fixed window of `BNSPELL_RATE_LIMIT` requests per `BNSPELL_RATE_WINDOW_SECS`, an optional `BNSPELL_DAILY_LIMIT` over 24 hours, and an optional cap on requests in flight (`BNSPELL_CLIENT_CONCURRENCY`). A rejected request does not count.
- **Per request**: `BNSPELL_MAX_TEXT_LENGTH` and `BNSPELL_REQUEST_TIMEOUT_SECS`. The timeout also stops the suggestion loop, which matters because suggestions dominate the cost: about 25 ms median and 75 ms p95 per misspelled word on the benchmark machine, so gibberish full of unknown words is the expensive case.
- **Whole process**: at most `BNSPELL_MAX_CONCURRENCY` suggestion or large-text jobs run at once, on the blocking thread pool. Others wait up to `BNSPELL_QUEUE_TIMEOUT_MS` and then get 503. Health checks, `/docs`, and small checks without suggestions never wait for a slot.

The limiter is in memory and per process; two replicas do not share counters. It tracks up to 100000 clients. When the table is full it first drops clients whose windows have all expired, then the least recently seen eighth, so a flood of new addresses cannot lock out everyone else.

Measured with a release build on an Intel Core i5-12400 (one request at a time, Bengali text with about 3% real typos from Bengali Wikipedia):

| Request | Time |
| --- | --- |
| `/api/suggest`, misspelled word | 25 ms median, 73 ms p95 |
| `/api/check`, 1000 characters, no suggestions / with suggestions | 0.7 ms / 22 ms |
| `/api/check`, 10000 characters | 4.5 ms / 0.86 s |
| `/api/check`, 100000 characters | 45 ms / 9.5 s |
| `/api/check`, 1000 characters of random letters, with suggestions | 6.6 s |

## Environment

| Variable | Default | |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | Bind address. |
| `PORT` | `8787` | Bind port. |
| `BNSPELL_DICT` | the embedded dictionary | Directory of `bn_BD.aff` and `bn_BD.dic`. Optional files in that directory: `bn_BD.freq`, `bn_BD.variants`, `bn_BD.removals`, `bn_BD.names`, `bn_BD.compounds`. |
| `BNSPELL_CORS_ORIGINS` | localhost only | `*` alone allows every origin (`Access-Control-Allow-Origin: *`, never with credentials). Otherwise a comma-separated list of exact origins, for example `https://app.example.com, http://localhost:3000`. Unset allows any `http` or `https` origin whose host is `localhost`, `127.0.0.1`, or `::1`. Setting a list replaces the localhost default; it does not add to it. Allowed methods are `GET`, `HEAD`, `POST`, and `OPTIONS`; preflights are cacheable for 24 hours. |
| `BNSPELL_TRUSTED_PROXY` | `false` | Set to `true` or `1` only when every request arrives through one reverse proxy. The client address is then the rightmost `X-Forwarded-For` entry, which is the peer that proxy accepted. Leave this unset when the port is reachable directly: clients can otherwise pick their own rate-limit bucket. |
| `BNSPELL_CLIENT_IP_HEADER` | unset | A header that holds the client's address, for example `CF-Connecting-IP` behind Cloudflare. It wins over `X-Forwarded-For` and the socket address; a missing or unparsable value falls back to them. Only safe when the proxy in front always sets or overwrites this header and nothing can reach the server around it. |
| `BNSPELL_RATE_LIMIT` | `60` | Requests per window per client. `0` turns the window off. |
| `BNSPELL_RATE_WINDOW_SECS` | `60` | Window length. `1` through `86400`. |
| `BNSPELL_DAILY_LIMIT` | `0` (off) | Requests per client per 24 hours, counted from the client's first request in that period. |
| `BNSPELL_CLIENT_CONCURRENCY` | `0` (off) | Requests one client may have in flight at once. |
| `BNSPELL_MAX_CONCURRENCY` | the number of CPUs | Spell-checking jobs that may run at once across all clients. `1` through `1024`. |
| `BNSPELL_QUEUE_TIMEOUT_MS` | `2000` | How long a job waits for a slot before the request gets 503. `0` through `60000`. |
| `BNSPELL_MAX_TEXT_LENGTH` | `100000` | Longest `text` on `/api/check`, in UTF-16 code units. `1` through `1000000`. |
| `BNSPELL_MAX_BODY_BYTES` | `1048576` | Request body cap. `1` through `8388608`. |
| `BNSPELL_REQUEST_TIMEOUT_SECS` | `30` | Per-request timeout. `1` through `86400`. |
| `BNSPELL_PUBLIC_URL` | unset | The `servers` URL in `/openapi.json`, for example `https://bnspell-api.example.com`. Unset uses `/`, which resolves to whatever host served the document. |

With `BNSPELL_RATE_LIMIT=0`, `BNSPELL_DAILY_LIMIT=0`, and `BNSPELL_CLIENT_CONCURRENCY=0`, no request is metered and no rate-limit headers are sent.

## Docker

Build from the repository root. The image builds the dictionary in a Node stage, compiles the binary, and runs as the unprivileged user `bnspell`. A `HEALTHCHECK` calls `GET /health`.

```sh
docker build -f crates/bnspell-api/Dockerfile -t bnspell-api .
docker run --rm -p 8787:8787 bnspell-api
curl -fsS http://127.0.0.1:8787/health
curl -fsS -X POST http://127.0.0.1:8787/api/check -H 'content-type: application/json' -d '{"text":"ঢাকা বাংলাদেস।"}'
```

Then open http://127.0.0.1:8787/docs.

Each release also pushes `ghcr.io/habibium/bnspell-api`, so you can skip the build. A release `vX.Y.Z` gets the tags `X.Y.Z`, `X.Y`, and `latest`; a prerelease gets only its full version. The image is public and needs no login to pull:

```sh
docker run --rm -p 8787:8787 ghcr.io/habibium/bnspell-api:latest
```

The image is `linux/amd64`. `BNSPELL_DICT` inside the image is `/opt/bnspell/dictionary`.

### Dokploy

Create an application from this GitHub repository, or from the `ghcr.io/habibium/bnspell-api` image.

- Build type: Dockerfile
- Dockerfile path: `crates/bnspell-api/Dockerfile`
- Docker context: the repository root (`.`)
- Container port: `8787`
- Environment: see below.
- Health check: HTTP `GET /health` on port `8787`. The image already has a Docker `HEALTHCHECK` for the same path.

Attach a domain in Dokploy and let it terminate TLS. Do not publish port `8787` on the host; with `BNSPELL_TRUSTED_PROXY=true`, anything that can connect directly can forge `X-Forwarded-For` and the client IP header.

For a private deployment that one site calls, set `BNSPELL_TRUSTED_PROXY=true` and `BNSPELL_CORS_ORIGINS` to that site. For a public instance behind Cloudflare, start from [`.env.example`](.env.example), which is what https://bnspell-api.habibium.com runs. It assumes:

- Cloudflare proxies the hostname (orange cloud) with SSL mode Full (strict), so Cloudflare sets `CF-Connecting-IP` on every request.
- Traefik only accepts connections from [Cloudflare's IP ranges](https://www.cloudflare.com/ips/), so nobody can send their own `CF-Connecting-IP` past it. Without that restriction, leave `BNSPELL_CLIENT_IP_HEADER` unset.
- Two to four vCPUs. Set `BNSPELL_MAX_CONCURRENCY` to one less than the vCPU count.

A Cloudflare rate-limiting rule makes a good outer layer, because it drops floods before they reach the server: for example, match `http.host eq "bnspell-api.habibium.com" and starts_with(http.request.uri.path, "/api/")`, count by IP, and block above 60 requests per 10 seconds for as long as your plan allows (10 seconds on the Free plan). Keep it looser than the server's own limits so normal clients see the server's 429 with its headers rather than Cloudflare's.

## Credits and licenses

The binary embeds the dictionary built from the word lists in this repository; its license files are in `dictionary/` of the `bengali-spell-checker` crate. The image builds the same dictionary into `/opt/bnspell/dictionary`. The project license is [GPL-3.0-only](../../LICENSE).

The base dictionary is the Bengali (Bangladesh) spellchecking dictionary by Jacob Thomas, version 0.01 (2 August 2022), licensed GPL-2.0-or-later. See its [Copyright](../../dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01/Copyright) file. Source: http://banglatypefoundry.com/spellchecker/

Word frequencies and the Wikipedia typo set are derived from Bengali Wikipedia ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). Most of the name list comes from [Wikidata](https://www.wikidata.org/) labels ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)). The `/docs` page loads [Scalar](https://github.com/scalar/scalar) (MIT) from jsDelivr at runtime.
