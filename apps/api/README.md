# API

From the repo root:

```sh
pnpm --filter api dev
```

That builds the dictionary, then listens on port 8787. Set `PORT` to use another port. Loading the dictionary takes a few seconds after the process is listening. `GET /api/health` returns `{ "ready": true }` when loading has finished.

Health:

```sh
curl -s localhost:8787/api/health
```

Check a passage:

```sh
curl -s -X POST localhost:8787/api/check \
  -H 'content-type: application/json' \
  -d '{"text":"আমি পরিক্ষায় পাশ করেছি।"}'
```

Suggestions for one word (query strings must be percent-encoded, which `-G --data-urlencode` does):

```sh
curl -s -G localhost:8787/api/suggest --data-urlencode 'word=পরিক্ষা'
```

`POST /api/check` also takes `"suggestions": false` to skip suggestions and `"limit"` (1 to 20, default 5); `/api/suggest` takes `limit` too.
