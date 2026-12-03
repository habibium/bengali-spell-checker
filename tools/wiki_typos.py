#!/usr/bin/env python3
"""Mine Bengali spelling replacements from bnwiki stub-meta-history.

A candidate revision has an edit summary that marks a spelling fix. Both
wikitexts are fetched (rvdiffto returns notcached until a diff is stored) and
reduced to token substitutions: one Bengali word to one Bengali word, edit
distance at most 3 code points after NFC. Piped link targets, non-article
links (category, file, interwiki), and template names are ignored. Unpiped
article links stay, because that text is what the reader sees.

Raw API responses are cached under --cache. Counts are once per revision.

Usage:
  python3 -I tools/wiki_typos.py self-test
  python3 -I tools/wiki_typos.py scan DUMP.xml.gz -o candidates.tsv
  python3 -I tools/wiki_typos.py fetch candidates.tsv --cache DIR
  python3 -I tools/wiki_typos.py extract --cache DIR -o pairs.tsv
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import html
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from difflib import SequenceMatcher
from html.parser import HTMLParser
from pathlib import Path

API = "https://bn.wikipedia.org/w/api.php"
USER_AGENT = "bengali-spell-checker-research/0.1 (https://github.com/habibium/bengali-spell-checker)"
DISTANCE_LIMIT = 3
CANDIDATE_BATCH = 24
# prop=revisions accepts 50 ids. A batch is a child plus its parent, so 24 stays under that.
# Two requests at a time is the politeness cap; maxlag backs off if the database lags.
FETCH_WORKERS = 2
MAX_LINE_CHARS = 200_000
MAX_LINE_TOKENS = 4000
MAX_HUNK_LINES = 6

# Same classes as packages/bengali-spell-checker/src/tokenize.ts and normalize.ts.
RUN_RE = re.compile(r"[0-9\u0980-\u09F1\u09FF\u200C\u200D]+")
DIGIT_RE = re.compile(r"[0-9\u09E6-\u09EF]")
LETTER_RE = re.compile(r"[\u0985-\u09B9\u09CE\u09DC-\u09DF\u09F0\u09F1]")

# বানানো is the verb "to make", not বানান. ো is checked after NFC.
_SPELLING_RE = re.compile(
    r"বানান(?!ো)"
    r"|টাইপো"
    r"|স্পেলিং"
    r"|(?<![A-Za-z])(?:typos?|misspell(?:ing|ings|ed|s)?|spellings?|spell[\s-]?checks?)(?![A-Za-z])",
    re.I,
)
_REVERT_RE = re.compile(
    r"(?<![A-Za-z])(?:reverts?|reverted|reverting|undo|undid|undone|rvv)(?![A-Za-z])"
    r"|প্রত্যাবর্তন|পূর্বাবস্থায়",
    re.I,
)

_TOKEN_RE = re.compile(br"<ns>(\d+)</ns>|<revision>(.*?)</revision>|</page>", re.S)
_ID_RE = re.compile(br"<id>(\d+)</id>")
_PARENT_RE = re.compile(br"<parentid>(\d+)</parentid>")
_COMMENT_RE = re.compile(br"<comment(?:\s[^>]*)?>(.*?)</comment>", re.S)

_NON_ARTICLE = frozenset(
    unicodedata.normalize("NFC", name).casefold()
    for name in (
        "File",
        "Image",
        "Media",
        "Category",
        "Special",
        "Template",
        "User",
        "Wikipedia",
        "Project",
        "Help",
        "Portal",
        "Draft",
        "Module",
        "MediaWiki",
        "Talk",
        "TimedText",
        "Event",
        "MOS",
        "Book",
        "চিত্র",
        "মিডিয়া",
        "বিষয়শ্রেণী",
        "বিশেষ",
        "টেমপ্লেট",
        "ব্যবহারকারী",
        "উইকিপিডিয়া",
        "সাহায্য",
        "প্রবেশদ্বার",
        "খসড়া",
        "মডিউল",
        "মিডিয়াউইকি",
        "আলাপ",
        "ইভেন্ট",
        "en",
        "bn",
        "commons",
        "c",
        "m",
        "w",
        "d",
        "q",
        "s",
        "b",
        "v",
        "n",
        "meta",
        "mw",
        "wikt",
        "wiktionary",
        "wikisource",
        "wikibooks",
        "wikidata",
        "wikiquote",
        "wikinews",
        "wikiversity",
        "wikivoyage",
        "phab",
    )
)


def nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def is_candidate_comment(comment: str) -> bool:
    text = nfc(comment)
    if _REVERT_RE.search(text):
        return False
    return _SPELLING_RE.search(text) is not None


def edit_distance(left: str, right: str, limit: int = DISTANCE_LIMIT) -> int | None:
    if left == right:
        return 0
    a = list(left)
    b = list(right)
    if abs(len(a) - len(b)) > limit:
        return None
    if len(a) < len(b):
        a, b = b, a
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        row_min = i
        for j, cb in enumerate(b, 1):
            best = cur[j - 1] + 1
            delete = prev[j] + 1
            if delete < best:
                best = delete
            sub = prev[j - 1] + (ca != cb)
            if sub < best:
                best = sub
            cur.append(best)
            if best < row_min:
                row_min = best
        if row_min > limit:
            return None
        prev = cur
    dist = prev[-1]
    return dist if dist <= limit else None


def letter_core(word: str) -> str:
    out: list[str] = []
    for ch in word:
        if ch.isdigit() or "\u09e6" <= ch <= "\u09ef":
            continue
        if unicodedata.category(ch)[0] in {"P", "S"}:
            continue
        out.append(ch)
    return "".join(out)


def accept_pair(wrong: str, right: str) -> bool:
    if wrong == right or not LETTER_RE.search(wrong) or not LETTER_RE.search(right):
        return False
    if letter_core(wrong) == letter_core(right):
        return False
    dist = edit_distance(wrong, right)
    return dist is not None and dist > 0


def _split_pipe(inner: str) -> tuple[str, str | None]:
    depth = 0
    i = 0
    n = len(inner)
    while i < n:
        if inner.startswith("[[", i):
            depth += 1
            i += 2
            continue
        if inner.startswith("]]", i) and depth:
            depth -= 1
            i += 2
            continue
        if inner[i] == "|" and depth == 0:
            return inner[:i], inner[i + 1 :]
        i += 1
    return inner, None


def _non_article_target(target: str) -> bool:
    title = target.strip()
    if title.startswith(":"):
        title = title[1:].lstrip()
    hash_at = title.find("#")
    if hash_at != -1:
        title = title[:hash_at]
    title = nfc(title.strip())
    colon = title.find(":")
    if colon <= 0:
        return False
    prefix = title[:colon].strip().replace("_", " ").casefold()
    return prefix in _NON_ARTICLE


def link_excluded_spans(line: str) -> list[tuple[int, int]]:
    spans: list[tuple[int, int]] = []
    n = len(line)
    i = 0
    while i < n:
        a = line.find("[[", i)
        if a < 0:
            break
        depth = 1
        k = a + 2
        while k < n and depth:
            if line.startswith("[[", k):
                depth += 1
                k += 2
            elif line.startswith("]]", k):
                depth -= 1
                k += 2
            else:
                k += 1
        if depth:
            inner_end = n
            link_end = n
        else:
            inner_end = k - 2
            link_end = k
        target, display = _split_pipe(line[a + 2 : inner_end])
        if _non_article_target(target):
            spans.append((a, link_end))
        elif display is not None:
            spans.append((a + 2, a + 2 + len(target)))
        i = link_end if link_end > a else a + 2
    return spans


def template_name_spans(line: str) -> list[tuple[int, int]]:
    spans: list[tuple[int, int]] = []
    n = len(line)
    i = 0
    while i < n:
        a = line.find("{{", i)
        if a < 0:
            break
        # {{{param}}} is not a template name.
        if a + 2 < n and line[a + 2] == "{":
            i = a + 2
            continue
        depth = 1
        k = a + 2
        name_end: int | None = None
        closed = False
        while k < n:
            if line.startswith("{{", k):
                depth += 1
                k += 2
                continue
            if line.startswith("}}", k):
                depth -= 1
                k += 2
                if depth == 0:
                    if name_end is None:
                        name_end = k - 2
                    closed = True
                    break
                continue
            if line[k] == "|" and depth == 1 and name_end is None:
                name_end = k
            k += 1
        if name_end is None:
            name_end = n
        end = name_end
        head = line[a + 2 : end]
        if head.lstrip().startswith("#"):
            colon = head.find(":")
            if colon != -1:
                end = a + 2 + colon
        if end > a + 2:
            spans.append((a + 2, end))
        if not closed:
            break
        i = k
    return spans


def excluded_spans(line: str) -> list[tuple[int, int]]:
    return link_excluded_spans(line) + template_name_spans(line)


def _overlaps(start: int, end: int, spans: list[tuple[int, int]]) -> bool:
    for a, b in spans:
        if start < b and a < end:
            return True
    return False


def tokens_of(line: str) -> list[tuple[str, int, int]]:
    spans = excluded_spans(line)
    found: list[tuple[str, int, int]] = []
    for match in RUN_RE.finditer(line):
        if _overlaps(match.start(), match.end(), spans):
            continue
        raw = match.group(0)
        if DIGIT_RE.search(raw) or not LETTER_RE.search(raw):
            continue
        word = nfc(raw)
        if LETTER_RE.search(word):
            found.append((word, match.start(), match.end()))
    return found


def _blank_comments(text: str) -> str:
    def repl(match: re.Match[str]) -> str:
        return re.sub(r"[^\n]", " ", match.group(0))

    return re.sub(r"<!--.*?-->", repl, text, flags=re.S)


def pairs_from_lines(old: str, new: str) -> set[tuple[str, str]]:
    if len(old) > MAX_LINE_CHARS or len(new) > MAX_LINE_CHARS:
        return set()
    old_tokens = tokens_of(nfc(_blank_comments(old)))
    new_tokens = tokens_of(nfc(_blank_comments(new)))
    if len(old_tokens) > MAX_LINE_TOKENS or len(new_tokens) > MAX_LINE_TOKENS:
        return set()
    matcher = SequenceMatcher(
        a=[token for token, _, _ in old_tokens],
        b=[token for token, _, _ in new_tokens],
        autojunk=False,
    )
    pairs: set[tuple[str, str]] = set()
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag != "replace" or i2 - i1 != 1 or j2 - j1 != 1:
            continue
        wrong = old_tokens[i1][0]
        right = new_tokens[j1][0]
        if accept_pair(wrong, right):
            pairs.add((wrong, right))
    return pairs


def pairs_from_wikitext(old: str, new: str) -> set[tuple[str, str]]:
    if old == new:
        return set()
    old_lines = old.split("\n")
    new_lines = new.split("\n")
    matcher = SequenceMatcher(a=old_lines, b=new_lines, autojunk=False)
    pairs: set[tuple[str, str]] = set()
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag != "replace" or i2 - i1 > MAX_HUNK_LINES or j2 - j1 > MAX_HUNK_LINES:
            continue
        pairs.update(pairs_from_lines("\n".join(old_lines[i1:i2]), "\n".join(new_lines[j1:j2])))
    return pairs


class _DiffParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[tuple[str | None, str | None]] = []
        self._capture: str | None = None
        self._buf: list[str] = []
        self._deleted: str | None = None
        self._added: str | None = None
        self._in_row = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "tr":
            self._in_row = True
            self._deleted = None
            self._added = None
            return
        if tag != "td":
            return
        classes = ""
        for key, value in attrs:
            if key == "class":
                classes = value or ""
                break
        kind = None
        for name in classes.split():
            if name == "diff-deletedline":
                kind = "del"
            elif name == "diff-addedline":
                kind = "add"
        if kind is None:
            return
        self._capture = kind
        self._buf = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "td" and self._capture:
            text = "".join(self._buf)
            if self._capture == "del":
                self._deleted = text
            else:
                self._added = text
            self._capture = None
        elif tag == "tr" and self._in_row:
            if self._deleted is not None or self._added is not None:
                self.rows.append((self._deleted, self._added))
            self._in_row = False

    def handle_data(self, data: str) -> None:
        if self._capture:
            self._buf.append(data)


def pairs_from_diff(body: str) -> set[tuple[str, str]]:
    if not body:
        return set()
    parser = _DiffParser()
    parser.feed(body)
    parser.close()
    pairs: set[tuple[str, str]] = set()
    for deleted, added in parser.rows:
        if not deleted or not added or deleted == added:
            continue
        pairs.update(pairs_from_lines(deleted, added))
    return pairs


def _open_dump(path: Path):
    if path.suffix == ".gz":
        return gzip.open(path, "rb")
    return path.open("rb")


def scan_dump(path: Path, output: Path, comments_path: Path | None) -> dict[str, int]:
    stats = {"revisions": 0, "ns0": 0, "candidates": 0, "reverts": 0}
    histogram: Counter[str] = Counter()
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(output.suffix + ".tmp")
    ns: str | None = None
    buf = b""
    started = time.perf_counter()
    with _open_dump(path) as source, temporary.open("w", encoding="utf-8", newline="\n") as handle:
        while True:
            chunk = source.read(1 << 20)
            if chunk:
                buf += chunk
            elif not buf:
                break
            last = buf.rfind(b"</revision>")
            if last < 0:
                if not chunk:
                    break
                continue
            end = last + len(b"</revision>")
            block = buf[:end]
            buf = buf[end:]
            for match in _TOKEN_RE.finditer(block):
                if match.group(1) is not None:
                    ns = match.group(1).decode()
                    continue
                if match.group(2) is None:
                    ns = None
                    continue
                stats["revisions"] += 1
                if stats["revisions"] % 1_000_000 == 0:
                    elapsed = time.perf_counter() - started
                    print(
                        f"... {stats['revisions']} revisions, {stats['candidates']} candidates, {elapsed:.0f}s",
                        file=sys.stderr,
                        flush=True,
                    )
                if ns != "0":
                    continue
                stats["ns0"] += 1
                comment_match = _COMMENT_RE.search(match.group(2))
                if comment_match is None:
                    continue
                comment = html.unescape(comment_match.group(1).decode("utf-8", "replace"))
                folded = nfc(comment)
                if _REVERT_RE.search(folded):
                    if _SPELLING_RE.search(folded):
                        stats["reverts"] += 1
                    continue
                if not _SPELLING_RE.search(folded):
                    continue
                parent_match = _PARENT_RE.search(match.group(2))
                id_match = _ID_RE.search(match.group(2))
                if parent_match is None or id_match is None:
                    continue
                revid = id_match.group(1).decode()
                parentid = parent_match.group(1).decode()
                flat = " ".join(comment.split())
                histogram[flat[:180]] += 1
                safe = flat.replace("\t", " ")[:500]
                handle.write(f"{revid}\t{parentid}\t{safe}\n")
                stats["candidates"] += 1
            if not chunk:
                break
    temporary.replace(output)
    if comments_path is not None:
        comments_path.parent.mkdir(parents=True, exist_ok=True)
        with comments_path.open("w", encoding="utf-8", newline="\n") as handle:
            for comment, count in histogram.most_common():
                handle.write(f"{count}\t{comment.replace(chr(9), ' ')}\n")
    print("top comments:", file=sys.stderr)
    for comment, count in histogram.most_common(12):
        print(f"  {count}\t{comment}", file=sys.stderr)
    return stats


def _read_pairs(path: Path, limit: int) -> list[tuple[int, int]]:
    rows: list[tuple[int, int]] = []
    seen: set[int] = set()
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if not line.strip():
                continue
            revid_text, parent_text, *_rest = line.split("\t")
            revid = int(revid_text)
            if revid in seen:
                continue
            seen.add(revid)
            rows.append((revid, int(parent_text)))
            if limit and len(rows) >= limit:
                break
    return rows


def _load_done(index_path: Path) -> set[int]:
    done: set[int] = set()
    if not index_path.is_file():
        return done
    with index_path.open(encoding="utf-8") as handle:
        for line in handle:
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 3 and parts[2] in {"ok", "missing"}:
                done.add(int(parts[0]))
    return done


def _is_retryable(status: int, body: bytes) -> bool:
    if status in {429, 500, 502, 503, 504}:
        return True
    try:
        code = json.loads(body).get("error", {}).get("code", "")
    except json.JSONDecodeError:
        return False
    return code in {"maxlag", "ratelimited", "readonly", "internal_api_error_DBQueryError"}


class ApiClient:
    def __init__(self, delay: float) -> None:
        self.delay = delay

    def get(self, params: dict[str, str]) -> bytes:
        params = {**params, "format": "json", "formatversion": "2", "maxlag": "5"}
        url = API + "?" + urllib.parse.urlencode(params)
        delay = 2.0
        last = "no response"
        for _attempt in range(8):
            request = urllib.request.Request(
                url,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "application/json",
                    "Accept-Encoding": "gzip",
                },
            )
            try:
                with urllib.request.urlopen(request, timeout=120) as response:
                    raw = response.read()
                    if response.headers.get("Content-Encoding") == "gzip":
                        raw = gzip.decompress(raw)
                    status = response.status
                    retry_after = response.headers.get("Retry-After")
            except urllib.error.HTTPError as error:
                raw = error.read()
                status = error.code
                retry_after = error.headers.get("Retry-After") if error.headers else None
                if error.headers and error.headers.get("Content-Encoding") == "gzip":
                    try:
                        raw = gzip.decompress(raw)
                    except gzip.BadGzipFile:
                        pass
                if _is_retryable(status, raw):
                    last = f"HTTP {status}"
                    _sleep_retry(delay, retry_after)
                    delay = min(delay * 2, 120)
                    continue
                raise RuntimeError(f"HTTP {status}: {raw[:300]!r}") from error
            except (TimeoutError, urllib.error.URLError) as error:
                last = str(error)
                _sleep_retry(delay, None)
                delay = min(delay * 2, 120)
                continue
            if _is_retryable(status, raw):
                last = "maxlag"
                _sleep_retry(delay, retry_after)
                delay = min(delay * 2, 120)
                continue
            time.sleep(self.delay)
            return raw
        raise RuntimeError(f"gave up after retries: {last}")


def _sleep_retry(delay: float, retry_after: str | None) -> None:
    wait = delay
    if retry_after:
        try:
            wait = max(wait, float(retry_after))
        except ValueError:
            pass
    time.sleep(min(wait, 120))


def _texts_from_payload(payload: dict) -> tuple[dict[int, str | None], set[int]]:
    if "error" in payload:
        raise RuntimeError(payload["error"].get("code", "error"))
    bad: set[int] = set()
    query = payload.get("query") or {}
    bad_node = query.get("badrevids") or []
    if isinstance(bad_node, dict):
        bad_node = list(bad_node.values())
    for item in bad_node:
        if isinstance(item, dict) and "revid" in item:
            bad.add(int(item["revid"]))
    texts: dict[int, str | None] = {}
    for page in query.get("pages") or []:
        for rev in page.get("revisions") or []:
            revid = int(rev["revid"])
            slot = (rev.get("slots") or {}).get("main") or {}
            content = slot.get("content")
            texts[revid] = content if isinstance(content, str) else None
    return texts, bad


def _batch_ids(batch: list[tuple[int, int]]) -> list[int]:
    ids: list[int] = []
    seen: set[int] = set()
    for child, parent in batch:
        for revid in (child, parent):
            if revid not in seen:
                seen.add(revid)
                ids.append(revid)
    return ids


def _fetch_batch(client: ApiClient, batch: list[tuple[int, int]]) -> tuple[str, bytes, list[str]]:
    ids = _batch_ids(batch)
    params = {
        "action": "query",
        "prop": "revisions",
        "rvprop": "ids|content",
        "rvslots": "main",
        "revids": "|".join(str(revid) for revid in ids),
    }
    raw = client.get(params)
    texts, bad = _texts_from_payload(json.loads(raw))
    key = hashlib.sha256(",".join(str(revid) for revid in ids).encode()).hexdigest()[:20]
    lines: list[str] = []
    for child, parent in batch:
        have_child = child not in bad and isinstance(texts.get(child), str)
        have_parent = parent not in bad and isinstance(texts.get(parent), str)
        status = "ok" if have_child and have_parent else "missing"
        lines.append(f"{child}\t{parent}\t{status}\t{key}\n")
    return key, gzip.compress(raw, compresslevel=6), lines


def fetch_texts(candidates: Path, cache: Path, delay: float, limit: int) -> None:
    cache.mkdir(parents=True, exist_ok=True)
    raw_dir = cache / "text"
    raw_dir.mkdir(exist_ok=True)
    index_path = cache / "fetched.tsv"
    done = _load_done(index_path)
    pending = [row for row in _read_pairs(candidates, limit) if row[0] not in done]
    print(f"to fetch {len(pending)} (already cached {len(done)})", file=sys.stderr, flush=True)
    if not pending:
        return
    batches = [pending[start : start + CANDIDATE_BATCH] for start in range(0, len(pending), CANDIDATE_BATCH)]
    # One client per worker so a retry sleep does not stall the other request.
    clients = [ApiClient(delay) for _ in range(FETCH_WORKERS)]
    started = time.perf_counter()
    done_rows = 0
    reported = 0
    with index_path.open("a", encoding="utf-8") as index, ThreadPoolExecutor(max_workers=FETCH_WORKERS) as pool:
        inflight: dict[Future[tuple[str, bytes, list[str]]], None] = {}
        next_batch = 0

        def submit() -> None:
            nonlocal next_batch
            if next_batch >= len(batches) or len(inflight) >= FETCH_WORKERS:
                return
            batch = batches[next_batch]
            client = clients[next_batch % FETCH_WORKERS]
            next_batch += 1
            inflight[pool.submit(_fetch_batch, client, batch)] = None

        submit()
        submit()
        while inflight:
            finished, _pending = wait(inflight, return_when=FIRST_COMPLETED)
            for future in finished:
                del inflight[future]
                key, blob, lines = future.result()
                (raw_dir / f"{key}.json.gz").write_bytes(blob)
                index.writelines(lines)
                index.flush()
                done_rows += len(lines)
            submit()
            submit()
            if done_rows - reported >= 240 or not inflight:
                reported = done_rows
                elapsed = time.perf_counter() - started
                print(
                    f"... fetched {done_rows}/{len(pending)} in {elapsed:.0f}s",
                    file=sys.stderr,
                    flush=True,
                )


def _fetched_rows(index_path: Path) -> dict[int, tuple[int, str, str]]:
    """Last status wins. Value is (parentid, status, cache key)."""
    rows: dict[int, tuple[int, str, str]] = {}
    with index_path.open(encoding="utf-8") as handle:
        for line in handle:
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 4:
                rows[int(parts[0])] = (int(parts[1]), parts[2], parts[3])
    return rows


def _add_pairs(agg: dict[tuple[str, str], list[int]], pairs: set[tuple[str, str]], revid: int) -> None:
    for pair in pairs:
        slot = agg.get(pair)
        if slot is None:
            agg[pair] = [1, revid]
        else:
            slot[0] += 1
            if revid < slot[1]:
                slot[1] = revid


def extract_pairs(cache: Path, output: Path, only: set[int] | None = None) -> dict[str, int]:
    rows = _fetched_rows(cache / "fetched.tsv")
    if only is not None:
        rows = {revid: row for revid, row in rows.items() if revid in only}
    by_file: dict[str, list[tuple[int, int]]] = defaultdict(list)
    stats = {"ok": 0, "missing": 0, "unchanged": 0, "no_pair": 0, "with_pairs": 0, "distinct": 0}
    for child, (parent, status, key) in rows.items():
        if status == "ok":
            by_file[key].append((child, parent))
            stats["ok"] += 1
        else:
            stats["missing"] += 1
    agg: dict[tuple[str, str], list[int]] = {}
    raw_dir = cache / "text"
    seen_files = 0
    for key, batch in by_file.items():
        raw = gzip.decompress((raw_dir / f"{key}.json.gz").read_bytes())
        texts, _bad = _texts_from_payload(json.loads(raw))
        for child, parent in batch:
            old = texts.get(parent)
            new = texts.get(child)
            if not isinstance(old, str) or not isinstance(new, str):
                stats["missing"] += 1
                continue
            if old == new:
                stats["unchanged"] += 1
                continue
            pairs = pairs_from_wikitext(old, new)
            if not pairs:
                stats["no_pair"] += 1
                continue
            stats["with_pairs"] += 1
            _add_pairs(agg, pairs, child)
        seen_files += 1
        if seen_files % 200 == 0:
            print(f"... extracted {seen_files}/{len(by_file)} batches", file=sys.stderr, flush=True)
    stats["distinct"] = len(agg)
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(output.suffix + ".tmp")
    order = sorted(agg, key=lambda pair: (-agg[pair][0], pair[0], pair[1]))
    with temporary.open("w", encoding="utf-8", newline="\n") as handle:
        for wrong, right in order:
            count, revid = agg[(wrong, right)]
            handle.write(f"{wrong}\t{right}\t{count}\t{revid}\n")
    temporary.replace(output)
    return stats


def self_test() -> None:
    assert is_candidate_comment("বানান সংশোধন")
    assert is_candidate_comment("/* ইতিহাস */ বানান ঠিক করা হয়েছে")
    assert is_candidate_comment("Fixed typo")
    assert is_candidate_comment("টাইপো ঠিক করা হয়েছে")
    assert is_candidate_comment("spelling")
    assert not is_candidate_comment("বানানো হয়েছে")
    assert not is_candidate_comment("clean up using [[Project:AWB|AWB]]")
    assert not is_candidate_comment("revert বানান সংশোধন")
    assert edit_distance("পরিক্ষা", "পরীক্ষা") == 1
    assert edit_distance("কখগঘঙ", "ক") is None
    assert edit_distance("কখগঘ", "ক") == 3
    assert not accept_pair("ক,", "ক.")
    assert not accept_pair("ক১", "ক২")
    prose = (
        "<tr><td class='diff-deletedline'><div>মাতার নাম চিংস্রাউ মারমা। "
        "[[বিষয়শ্রেণী:আম]] {{আম}} {{#if:আম|হ্যাঁ}} {{তথ্য|পরিক্ষা}} [[আম|দৃশ্য]] "
        "[[পরিক্ষা]]</div></td>"
        "<td class='diff-addedline'><div>মাতার নাম চিংম্রাউ মারমা। "
        "[[বিষয়শ্রেণী:আমা]] {{আমা}} {{#if:আমা|হ্যাঁ}} {{তথ্য|পরীক্ষা}} [[আমা|দৃশ্য]] "
        "[[পরীক্ষা]]</div></td></tr>"
    )
    got = pairs_from_diff(prose)
    # আম → আমা survives only as the #if condition. The category, the template
    # name, and the piped target are the same characters and must not add pairs.
    assert got == {("চিংস্রাউ", "চিংম্রাউ"), ("পরিক্ষা", "পরীক্ষা"), ("আম", "আমা")}, got
    pipe_only = (
        "<tr><td class='diff-deletedline'><div>[[পরিক্ষা|দৃশ্য]]</div></td>"
        "<td class='diff-addedline'><div>[[পরীক্ষা|দৃশ্য]]</div></td></tr>"
    )
    assert pairs_from_diff(pipe_only) == set()
    far = (
        "<tr><td class='diff-deletedline'><div>কখগঘঙ</div></td>"
        "<td class='diff-addedline'><div>ক</div></td></tr>"
    )
    assert pairs_from_diff(far) == set()
    hidden = "শব্দ <!-- আম --> চিংস্রাউ"
    hidden_new = "শব্দ <!-- আমা --> চিংম্রাউ"
    assert pairs_from_wikitext(hidden, hidden_new) == {("চিংস্রাউ", "চিংম্রাউ")}
    wikitext_old = "মাতার নাম চিংস্রাউ মারমা।\n[[বিষয়শ্রেণী:আম]]\n"
    wikitext_new = "মাতার নাম চিংম্রাউ মারমা।\n[[বিষয়শ্রেণী:আমা]]\n"
    assert pairs_from_wikitext(wikitext_old, wikitext_new) == {("চিংস্রাউ", "চিংম্রাউ")}
    print("self-test ok")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)

    scan = sub.add_parser("scan", help="list spelling revisions in a stub-meta-history dump")
    scan.add_argument("dump", type=Path)
    scan.add_argument("-o", "--output", type=Path, required=True)
    scan.add_argument("--comments", type=Path, help="write a comment histogram")

    fetch = sub.add_parser("fetch", help="download parent and child wikitext for candidates")
    fetch.add_argument("candidates", type=Path)
    fetch.add_argument("--cache", type=Path, required=True)
    fetch.add_argument("--delay", type=float, default=0.2)
    fetch.add_argument("--limit", type=int, default=0, help="stop after N candidates (0 = all)")

    extract = sub.add_parser("extract", help="aggregate word pairs from cached diffs")
    extract.add_argument("--cache", type=Path, required=True)
    extract.add_argument("-o", "--output", type=Path, required=True)
    extract.add_argument(
        "--candidates",
        type=Path,
        help="count only revision ids listed in this candidates file",
    )

    sub.add_parser("self-test")
    args = parser.parse_args()
    if args.cmd == "self-test":
        self_test()
    elif args.cmd == "scan":
        stats = scan_dump(args.dump, args.output, args.comments)
        for key, value in stats.items():
            print(f"{key}\t{value}")
    elif args.cmd == "fetch":
        fetch_texts(args.candidates, args.cache, args.delay, args.limit)
    elif args.cmd == "extract":
        only = None
        if args.candidates is not None:
            only = {revid for revid, _parent in _read_pairs(args.candidates, 0)}
        stats = extract_pairs(args.cache, args.output, only)
        for key, value in stats.items():
            print(f"{key}\t{value}")
    else:
        raise AssertionError(args.cmd)


if __name__ == "__main__":
    main()
