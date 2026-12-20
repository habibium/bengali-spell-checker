#!/usr/bin/env python3
"""Build the Wikidata section of data/names.txt.

Wikidata is CC0. Labels are untrusted text: they are tokenized and filtered,
never executed. The service is queried with a generic User-Agent, one page at
a time, with a pause between requests.

Usage:
  python3 -I tools/wikidata_names.py --self-test
  python3 -I tools/wikidata_names.py \\
    --freq packages/bengali-spell-checker/data/generated/bnwiki-freq.tsv \\
    --flags-dir path/to/corpus-tsv-dir \\
    --triage path/to/triage.tsv
"""

from __future__ import annotations

import argparse
import json
import random
import re
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "packages" / "bengali-spell-checker"
DATA = PACKAGE / "data"
NAMES_PATH = DATA / "names.txt"
ENDPOINT = "https://query.wikidata.org/sparql"
USER_AGENT = "bengali-spell-checker-names/0.1 (open-source research)"
MARKER = "# From Wikidata labels (CC0), filtered by Wikipedia frequency"
ITEM_PREFIX = "http://www.wikidata.org/entity/"
PAUSE_SECONDS = 1.0

NUKTA = "\u09bc"
YY = "\u09af" + NUKTA  # য়
RRA = "\u09a1" + NUKTA  # ড়
ANUSVARA = "\u0982"

RUN = re.compile(r"[0-9\u0980-\u09F1\u09FF\u200C\u200D]+")
DIGIT = re.compile(r"[0-9\u09E6-\u09EF]")
LETTER = re.compile(r"[\u0985-\u09B9\u09CE\u09DC-\u09DF\u09F0\u09F1]")
INVISIBLE = re.compile(r"[\u200B-\u200D\uFEFF]")
VALID_WORD = re.compile(r"^[\u0985-\u09B9\u09CE\u09DC-\u09DF\u09F0\u09F1][\u0980-\u09FF.\-\u2019]*$")

CONSONANTS = set("কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহৎ")
VOWEL_SIGNS = set("াোুূৃেৈৌ")
I_SIGNS = set("িী")
INDEPENDENT = set("অআইঈউঊএঐওঔ")

# Same pairs the dictionary uses when deciding a token is just a misspelling.
CONFUSION_GROUPS = (
    {"ি", "ী"},
    {"ু", "ূ"},
    {"ন", "ণ"},
    {"শ", "ষ", "স"},
    {"জ", "য"},
    {ANUSVARA, "ঙ"},
    {"ত", "ৎ"},
    {"র", RRA},
)

PERSON = ("দেরকে", "দেরই", "দেরও", "দের", "রাই", "রাও", "রা")


def normalize(text: str) -> str:
    return INVISIBLE.sub("", unicodedata.normalize("NFC", text))


# High-frequency label pieces that are not names. A four-letter minimum still lets these through.
NOT_NAMES = frozenset(normalize(word) for word in ("দ্যা", "ফ্রম", "খ্রি", "প্রি", "এক্স"))


def valid_word(word: str) -> bool:
    return bool(VALID_WORD.fullmatch(word))


def tokenize(text: str) -> list[str]:
    tokens: list[str] = []
    for match in RUN.finditer(text):
        word = match.group(0)
        if DIGIT.search(word) or not LETTER.search(word):
            continue
        token = normalize(word)
        if token:
            tokens.append(token)
    return tokens


def ending_class(stem: str) -> str | None:
    if stem.endswith(NUKTA):
        return "cons"
    last = stem[-1]
    if last == ANUSVARA:
        return "anus"
    if last in CONSONANTS:
        return "cons"
    if last in VOWEL_SIGNS:
        return "vsign"
    if last in I_SIGNS:
        return "isign"
    if last in INDEPENDENT:
        return "indep"
    return None


def _suffixes() -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []

    def add(klass: str, suffixes: tuple[str, ...]) -> None:
        for suffix in suffixes:
            pairs.append((normalize(suffix), klass))

    add(
        "cons",
        (
            "েরাই",
            "েরাও",
            "েরা",
            "েরই",
            "েরও",
            "ের",
            "েই",
            "েও",
            "ে",
            "কেই",
            "কেও",
            "কে",
            *PERSON,
        ),
    )
    add(
        "vsign",
        ("তেই", "তেও", "তে", "রই", "রও", "র", YY, "কেই", "কেও", "কে", *PERSON),
    )
    add("isign", ("তেই", "তেও", "তে", "রই", "রও", "র", "কেই", "কেও", "কে", *PERSON))
    add(
        "indep",
        (
            YY + "েরই",
            YY + "েরও",
            YY + "ের",
            YY + "ে",
            "তেই",
            "তেও",
            "তে",
            "কেই",
            "কেও",
            "কে",
            *PERSON,
        ),
    )
    # ের/এর are not generated for ং, but storing them as stems would bless the typo.
    add(
        "anus",
        (
            YY + "েরই",
            YY + "েরও",
            YY + "ের",
            YY + "েই",
            YY + "েও",
            YY + "ে",
            "কেই",
            "কেও",
            "কে",
            "দের",
            "রা",
            "এর",
            "ের",
            "এ",
            "ে",
        ),
    )
    add(
        "any",
        (
            "গুলোতেই",
            "গুলোতেও",
            "গুলোকেই",
            "গুলোকেও",
            "গুলোরই",
            "গুলোরও",
            "গুলিকেই",
            "গুলিকেও",
            "গুলিরই",
            "গুলিরও",
            "গুলাকেই",
            "গুলাকেও",
            "গুলারই",
            "গুলারও",
            "গুলোতে",
            "গুলোকে",
            "গুলোর",
            "গুলো" + YY,
            "গুলিকে",
            "গুলির",
            "গুলাকে",
            "গুলার",
            "টাতেই",
            "টাতেও",
            "টিকেই",
            "টিকেও",
            "টাকেই",
            "টাকেও",
            "টারই",
            "টারও",
            "টিরই",
            "টিরও",
            "গুলোই",
            "গুলোও",
            "গুলিই",
            "গুলিও",
            "গুলাও",
            "গুলাই",
            "টাতে",
            "টিতে",
            "টাকে",
            "টার",
            "টিকে",
            "টির",
            "টাই",
            "টাও",
            "টা" + YY,
            "টিই",
            "টিও",
            "টি" + YY,
            "গুলো",
            "গুলি",
            "গুলা",
            "টা",
            "টি",
        ),
    )
    # Longest suffix first so a short ending is not the only one considered.
    unique = list(dict.fromkeys(pairs))
    unique.sort(key=lambda item: len(item[0]), reverse=True)
    return unique


SUFFIXES = _suffixes()


def strip_case(
    word: str,
    tokens: set[str],
    freq: dict[str, tuple[int, int]],
) -> str:
    """Return the base if an attested stem explains this inflected token.

    ব্যাংকে is ব্যাংক+ে, not ব্যাং+কে, when ব্যাংক is the more frequent stem.
    A form much more common than every stem (নোংরা) stays whole.
    """
    form_count = freq.get(word, (0, 0))[0]
    found: list[tuple[bool, int, int, str]] = []
    for suffix, klass in SUFFIXES:
        if len(word) <= len(suffix) or not word.endswith(suffix):
            continue
        stem = word[: -len(suffix)]
        if len(stem) < 2 or not valid_word(stem):
            continue
        if klass != "any" and ending_class(stem) != klass:
            continue
        count, doc = freq.get(stem, (0, 0))
        if stem not in tokens and doc < 3:
            continue
        if form_count > max(count, 1) * 2:
            continue
        found.append((stem in tokens, count, len(stem), stem))
    if not found:
        return word
    found.sort(reverse=True)
    return found[0][3]


def graphemes(word: str) -> list[str]:
    parts: list[str] = []
    index = 0
    while index < len(word):
        if index + 1 < len(word) and word[index + 1] == NUKTA:
            parts.append(word[index : index + 2])
            index += 2
        else:
            parts.append(word[index])
            index += 1
    return parts


def confusion_group(grapheme: str) -> set[str] | None:
    for group in CONFUSION_GROUPS:
        if grapheme in group:
            return group
    return None


def one_edits(word: str) -> list[str]:
    parts = graphemes(word)
    edits: list[str] = []
    seen: set[str] = set()
    for index, part in enumerate(parts):
        group = confusion_group(part)
        if group is None:
            continue
        for alt in group:
            if alt == part:
                continue
            edited = parts.copy()
            edited[index] = alt
            variant = normalize("".join(edited))
            if variant and variant != word and variant not in seen and valid_word(variant):
                seen.add(variant)
                edits.append(variant)
    return edits


class QueryError(Exception):
    pass


class QueryTimeout(QueryError):
    pass


def sparql_quote(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def fetch_sparql(query: str, timeout: float) -> list[dict[str, str]]:
    data = urllib.parse.urlencode({"query": query}).encode()
    request = urllib.request.Request(
        ENDPOINT,
        data=data,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/sparql-results+json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            body = response.read()
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:500]
        if error.code in {429, 500, 502, 503, 504} or "Timeout" in detail:
            raise QueryTimeout(f"HTTP {error.code}: {detail}") from error
        raise QueryError(f"HTTP {error.code}: {detail}") from error
    except (TimeoutError, urllib.error.URLError) as error:
        raise QueryTimeout(str(error)) from error
    if b"TimeoutException" in body or b"QueryTimeoutException" in body:
        raise QueryTimeout(body[:300].decode("utf-8", "replace"))
    payload = json.loads(body)
    rows: list[dict[str, str]] = []
    for binding in payload["results"]["bindings"]:
        item = binding.get("item", {}).get("value", "")
        text = binding.get("text", {}).get("value", "")
        if item.startswith(ITEM_PREFIX) and text:
            rows.append({"item": item, "text": " ".join(text.split())})
    return rows


def build_query(pattern: str, country: str, kind: str, cursor: tuple[str, str] | None, limit: int) -> str:
    predicate = "rdfs:label" if kind == "label" else "skos:altLabel"
    cursor_filter = ""
    if cursor is not None:
        item, text = cursor
        cursor_filter = (
            f"FILTER(STR(?item) > {sparql_quote(item)} || "
            f"(STR(?item) = {sparql_quote(item)} && STR(?text) > {sparql_quote(text)}))"
        )
    return f"""
SELECT ?item ?text WHERE {{
  {pattern}
  {country}
  ?item {predicate} ?text .
  FILTER(LANG(?text) = "bn")
  {cursor_filter}
}}
ORDER BY ?item ?text
LIMIT {limit}
"""


def direct_p31(qid: str) -> str:
    return f"?item wdt:P31 wd:{qid} ."


def person_country(qid: str) -> str:
    # P27 is indexed. Adding P17 with UNION makes the same slice time out.
    return f"?item wdt:P27 wd:{qid} ."


def place_country(qid: str) -> str:
    return f"?item wdt:P17 wd:{qid} ."


# A global P31/P279* walk times out, and so does a citizenship scan of a large
# country. People outside Bangladesh, India, and Pakistan come from Bengali
# Wikipedia articles. Places and organizations are the concrete classes below.
# (class, slice, qid, country clause or "")
CONCRETE: tuple[tuple[str, str, str, str], ...] = (
    ("country", "country", "Q6256", ""),
    ("settlement", "city", "Q515", ""),
    ("settlement", "big-city", "Q1549591", ""),
    ("settlement", "town", "Q3957", ""),
    ("settlement", "village-bd", "Q532", place_country("Q902")),
    ("settlement", "village-in", "Q532", place_country("Q668")),
    ("settlement", "municipality-bd", "Q15284", place_country("Q902")),
    ("settlement", "municipality-in", "Q15284", place_country("Q668")),
    ("settlement", "settlement-bd", "Q486972", place_country("Q902")),
    ("settlement", "settlement-in", "Q486972", place_country("Q668")),
    ("admin", "upazila", "Q620471", ""),
    ("admin", "bd-district", "Q152732", ""),
    ("admin", "bd-division", "Q878040", ""),
    ("admin", "admin-bd", "Q56061", place_country("Q902")),
    ("admin", "admin-in", "Q56061", place_country("Q668")),
    ("organization", "organization", "Q43229", ""),
    ("organization", "business", "Q4830453", ""),
    ("organization", "university", "Q3918", ""),
    ("organization", "school", "Q3914", ""),
    ("organization", "agency", "Q327333", ""),
    ("organization", "newspaper", "Q11032", ""),
    ("organization", "bank", "Q22687", ""),
    ("company", "company", "Q783794", ""),
    ("company", "public-company", "Q891723", ""),
    ("company", "enterprise", "Q6881511", ""),
    ("sports", "club", "Q847017", ""),
    ("sports", "football-club", "Q476028", ""),
    ("sports", "team", "Q12973014", ""),
    ("party", "party", "Q7278", ""),
    ("river", "river", "Q4022", ""),
    ("mountain", "mountain", "Q8502", ""),
    ("mountain", "range", "Q46831", ""),
)
FAST_PAGES = (2000, 500, 200)
SLOW_PAGES = (1000, 400, 150)


def jobs(only: set[str] | None) -> list[tuple[str, str, str, str, str, tuple[int, ...]]]:
    """(class, slice, kind, pattern, country clause, page sizes)."""
    planned: list[tuple[str, str, str, str, str, tuple[int, ...]]] = []

    def add(class_name: str, slice_name: str, pattern: str, country: str, sizes: tuple[int, ...]) -> None:
        if only is not None and class_name not in only:
            return
        for kind in ("label", "alias"):
            planned.append((class_name, slice_name, kind, pattern, country, sizes))

    # Citizenship scans are fast for Bangladesh, India, and Pakistan. A bare scan of
    # a large country times out, so everyone else is taken from Bengali Wikipedia.
    human = direct_p31("Q5")
    for slice_name, qid in (("bd", "Q902"), ("in", "Q668"), ("pk", "Q843")):
        add("human", slice_name, human, person_country(qid), FAST_PAGES)
    add(
        "human",
        "wiki",
        "?article schema:about ?item ; schema:isPartOf <https://bn.wikipedia.org/> .\n  ?item wdt:P31 wd:Q5 .",
        "",
        SLOW_PAGES,
    )
    for class_name, slice_name, qid, country in CONCRETE:
        sizes = FAST_PAGES if class_name in {"country", "party", "admin"} else SLOW_PAGES
        add(class_name, slice_name, direct_p31(qid), country, sizes)
    return planned


def cache_paths(cache_dir: Path, class_name: str, slice_name: str, kind: str) -> tuple[Path, Path]:
    base = cache_dir / f"{class_name}__{slice_name}__{kind}"
    return base.with_suffix(".tsv"), base.with_suffix(".done")


def read_cursor(path: Path) -> tuple[str, str] | None:
    if not path.is_file() or path.stat().st_size == 0:
        return None
    last = ""
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                last = line
    item, text = last.rstrip("\n").split("\t", 1)
    return ITEM_PREFIX + item, text


def fetch_job(
    cache_dir: Path,
    class_name: str,
    slice_name: str,
    kind: str,
    pattern: str,
    country: str,
    page_sizes: tuple[int, ...] = FAST_PAGES,
) -> int:
    path, done = cache_paths(cache_dir, class_name, slice_name, kind)
    if done.is_file():
        print(f"cached {class_name}/{slice_name}/{kind}", file=sys.stderr, flush=True)
        return 0
    path.parent.mkdir(parents=True, exist_ok=True)
    cursor = read_cursor(path)
    added = 0
    pages = 0
    # A resumed slice already proved that a large page can time out.
    page_size = page_sizes[-1] if cursor is not None else page_sizes[0]
    while True:
        pages += 1
        if pages > 800:
            raise QueryError(f"too many pages for {class_name}/{slice_name}/{kind}")
        rows: list[dict[str, str]] | None = None
        attempts = 4 if page_size == page_sizes[-1] else 2
        for attempt in range(attempts):
            time.sleep(PAUSE_SECONDS)
            try:
                rows = fetch_sparql(build_query(pattern, country, kind, cursor, page_size), timeout=40)
                break
            except QueryTimeout as error:
                print(
                    f"timeout {class_name}/{slice_name}/{kind} page={page_size} attempt={attempt + 1}: {error}",
                    file=sys.stderr,
                    flush=True,
                )
                time.sleep(8 * (attempt + 1))
        if rows is None:
            smaller = [size for size in page_sizes if size < page_size]
            if not smaller:
                raise QueryTimeout(f"{class_name}/{slice_name}/{kind} still timing out at page size {page_size}")
            page_size = smaller[0]
            pages -= 1
            continue
        fresh = []
        for row in rows:
            item = row["item"]
            text = row["text"]
            if cursor is not None and (item, text) <= cursor:
                continue
            fresh.append(row)
        if not fresh:
            if len(rows) < page_size:
                done.write_text("ok\n", encoding="utf-8")
                return added
            raise QueryError(f"no progress for {class_name}/{slice_name}/{kind}")
        with path.open("a", encoding="utf-8") as handle:
            for row in fresh:
                qid = row["item"].removeprefix(ITEM_PREFIX)
                handle.write(f"{qid}\t{row['text']}\n")
        cursor = (fresh[-1]["item"], fresh[-1]["text"])
        added += len(fresh)
        print(
            f"fetched {class_name}/{slice_name}/{kind} +{len(fresh)} (job {added})",
            file=sys.stderr,
            flush=True,
        )
        if len(rows) < page_size:
            done.write_text("ok\n", encoding="utf-8")
            return added


def load_cache(cache_dir: Path) -> dict[str, list[tuple[str, str]]]:
    """class -> list of (kind, text)."""
    grouped: dict[str, list[tuple[str, str]]] = defaultdict(list)
    if not cache_dir.is_dir():
        return grouped
    for path in sorted(cache_dir.glob("*.tsv")):
        class_name = path.name.split("__", 1)[0]
        kind = "alias" if path.name.endswith("__alias.tsv") else "label"
        with path.open(encoding="utf-8") as handle:
            for line in handle:
                line = line.rstrip("\n")
                if not line or "\t" not in line:
                    continue
                _qid, text = line.split("\t", 1)
                grouped[class_name].append((kind, text))
    return grouped


def load_freq(path: Path) -> dict[str, tuple[int, int]]:
    freq: dict[str, tuple[int, int]] = {}
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 3 or parts[0].startswith("#"):
                continue
            word = normalize(parts[0])
            if not word:
                continue
            freq[word] = (int(parts[1]), int(parts[2]))
    return freq


def load_flags(paths: list[Path]) -> set[str]:
    flags: set[str] = set()
    for path in paths:
        files = sorted(path.glob("*.tsv")) if path.is_dir() else [path]
        for file in files:
            with file.open(encoding="utf-8") as handle:
                for index, line in enumerate(handle):
                    word = line.split("\t", 1)[0].strip()
                    if index == 0 and word == "word":
                        continue
                    word = normalize(word)
                    if word:
                        flags.add(word)
    return flags


def load_misspellings(complex_words: Path, triage: Path | None) -> set[str]:
    bad: set[str] = set()
    text = complex_words.read_text(encoding="utf-8")
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if " - " in line:
            left = line.split(" - ", 1)[0]
        elif " -" in line:
            left = line.split(" -", 1)[0]
        else:
            continue
        word = normalize(left.strip())
        if word:
            bad.add(word)
    if triage is not None and triage.is_file():
        with triage.open(encoding="utf-8") as handle:
            for index, line in enumerate(handle):
                parts = line.rstrip("\n").split("\t")
                if index == 0 or len(parts) < 3:
                    continue
                if parts[2] != "misspelling":
                    continue
                word = normalize(parts[0])
                if word:
                    bad.add(word)
    return bad


def word_from_data_line(line: str) -> str | None:
    text = line.strip()
    if not text or text.startswith("#"):
        return None
    if "\t" in text:
        text = text.split("\t", 1)[0].strip()
    if text.endswith("/stem"):
        text = text[: -len("/stem")]
    elif text.endswith("/noun"):
        text = text[: -len("/noun")]
    word = normalize(text)
    if not word or not valid_word(word):
        return None
    return word


def load_existing_data(names_hand: str) -> set[str]:
    existing: set[str] = set()
    files = [
        DATA / "additions.txt",
        DATA / "wiki-standard.txt",
        DATA / "variants.txt",
        DATA / "removals.txt",
        DATA / "word-frequency.tsv",
    ]
    for path in files:
        for line in path.read_text(encoding="utf-8").splitlines():
            if path.name == "variants.txt" and "\t" in line and not line.startswith("#"):
                left, right = line.split("\t", 1)
                for side in (left, right):
                    word = word_from_data_line(side)
                    if word:
                        existing.add(word)
                continue
            word = word_from_data_line(line)
            if word:
                existing.add(word)
    for line in names_hand.splitlines():
        word = word_from_data_line(line)
        if word:
            existing.add(word)
    return existing


def hand_names(text: str) -> str:
    if MARKER in text:
        text = text.split(MARKER, 1)[0]
    return text.rstrip() + "\n"


def rejected_by_checker(checker: Path, dict_dir: Path, words: list[str]) -> set[str]:
    # `bnspell check` also suggests, which is far too slow for this list.
    # The library's correct() test is the same accept/reject decision.
    del checker
    if not words:
        return set()
    cache = DATA / "generated" / "wikidata-check-input.txt"
    script = DATA / "generated" / "wikidata-check.mjs"
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text("\n".join(words) + "\n", encoding="utf-8")
    script.write_text(
        """
import { readFileSync } from "node:fs";
import { createSpellChecker } from "../../src/index.ts";

const dir = process.argv[2];
const file = process.argv[3];
const read = (name) => readFileSync(`${dir}/${name}`, "utf8");
const spell = await createSpellChecker({
  aff: read("bn_BD.aff"),
  dic: read("bn_BD.dic"),
  freq: read("bn_BD.freq"),
  variants: read("bn_BD.variants"),
  removals: read("bn_BD.removals"),
}, { strict: false });
for (const word of readFileSync(file, "utf8").split("\\n")) {
  if (word && !spell.correct(word)) console.log(word);
}
""",
        encoding="utf-8",
    )
    result = subprocess.run(
        ["pnpm", "exec", "tsx", str(script), str(dict_dir), str(cache)],
        check=False,
        capture_output=True,
        text=True,
        cwd=PACKAGE,
    )
    if result.returncode != 0:
        raise SystemExit(f"spell check failed: {result.stderr.strip()}")
    rejected: set[str] = set()
    for line in result.stdout.splitlines():
        if line:
            rejected.add(normalize(line))
    return rejected


def filter_names(
    grouped: dict[str, list[tuple[str, str]]],
    freq: dict[str, tuple[int, int]],
    flags: set[str],
    misspellings: set[str],
    existing: set[str],
    checker: Path,
    dict_dir: Path,
) -> tuple[list[tuple[str, int]], dict[str, dict[str, int]], list[tuple[str, str, int, int]]]:
    token_classes: dict[str, set[str]] = defaultdict(set)
    long_labels = 0
    for class_name, rows in grouped.items():
        for _kind, text in rows:
            if len(text) > 400:
                long_labels += 1
                continue
            for token in tokenize(text):
                token_classes[token].add(class_name)

    tokens = set(token_classes)
    bases: dict[str, set[str]] = defaultdict(set)
    base_classes: dict[str, set[str]] = defaultdict(set)
    for token, classes in token_classes.items():
        base = strip_case(token, tokens, freq)
        bases[base].add(token)
        base_classes[base].update(classes)

    reasons: dict[str, str] = {}
    for base, surfaces in bases.items():
        if not valid_word(base):
            reasons[base] = "invalid"
        elif len(base) < 4 or "ঃ" in base:
            # Two- and three-letter nouns inflect into ordinary words. ঃ marks মোঃ, ডঃ, মিঃ.
            reasons[base] = "short"
        elif base in NOT_NAMES:
            reasons[base] = "not_name"
        else:
            _count, doc = freq.get(base, (0, 0))
            attested = doc >= 3 or base in flags or any(surface in flags for surface in surfaces)
            if not attested:
                reasons[base] = "not_attested"

    pending = [base for base in bases if base not in reasons]
    edits: dict[str, list[str]] = {}
    check_words: list[str] = []
    seen_check: set[str] = set()
    for base in pending:
        edits[base] = one_edits(base)
        for word in (base, *edits[base]):
            if word not in seen_check:
                seen_check.add(word)
                check_words.append(word)
    print(f"checking {len(check_words)} words", file=sys.stderr)
    rejected = rejected_by_checker(checker, dict_dir, check_words)

    guard_examples: list[tuple[str, str, int, int]] = []
    for base in pending:
        if base in rejected:
            continue
        reasons[base] = "accepted"
    still = [base for base in pending if reasons.get(base) is None]
    for base in still:
        if base in misspellings:
            reasons[base] = "misspelling"
            continue
        count = freq.get(base, (0, 0))[0]
        guarded = False
        for variant in edits[base]:
            variant_count = freq.get(variant, (0, 0))[0]
            if variant not in rejected and variant_count >= 20 * count:
                reasons[base] = "confusion_guard"
                guard_examples.append((base, variant, count, variant_count))
                guarded = True
                break
        if guarded:
            continue
        if base in existing:
            reasons[base] = "in_data"
            continue
        reasons[base] = "kept"

    kept = [(base, freq.get(base, (0, 0))[0]) for base, reason in reasons.items() if reason == "kept"]
    kept.sort(key=lambda item: (-item[1], item[0]))

    per_class: dict[str, dict[str, int]] = {}
    classes = sorted({class_name for names in base_classes.values() for class_name in names})
    for class_name in classes:
        counts: dict[str, int] = defaultdict(int)
        for base, reason in reasons.items():
            if class_name in base_classes[base]:
                counts[reason] += 1
        per_class[class_name] = dict(counts)
    per_class["_long_labels"] = {"skipped": long_labels}
    return kept, per_class, guard_examples


def write_names(kept: list[tuple[str, int]]) -> None:
    hand = hand_names(NAMES_PATH.read_text(encoding="utf-8"))
    lines = [hand.rstrip("\n"), "", MARKER]
    for word, _count in kept:
        lines.append(f"{word}/noun")
    NAMES_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")


def report(
    kept: list[tuple[str, int]],
    per_class: dict[str, dict[str, int]],
    guard_examples: list[tuple[str, str, int, int]],
) -> str:
    lines = ["class\ttokens\tkept\texcluded"]
    filter_names = (
        "invalid",
        "short",
        "not_name",
        "not_attested",
        "accepted",
        "misspelling",
        "confusion_guard",
        "in_data",
    )
    for class_name in sorted(name for name in per_class if not name.startswith("_")):
        counts = per_class[class_name]
        total = sum(counts.values())
        kept_n = counts.get("kept", 0)
        excluded = ", ".join(f"{name} {counts.get(name, 0)}" for name in filter_names)
        lines.append(f"{class_name}\t{total}\t{kept_n}\t{excluded}")
    lines.append(f"long_labels_skipped\t{per_class.get('_long_labels', {}).get('skipped', 0)}")
    lines.append(f"kept_total\t{len(kept)}")
    rng = random.Random(1)
    kept_sample = rng.sample(kept, min(60, len(kept)))
    lines.append("kept_sample")
    for word, count in kept_sample:
        lines.append(f"{word}\t{count}")
    guard_sample = guard_examples
    if len(guard_sample) > 30:
        guard_sample = rng.sample(guard_examples, 30)
    lines.append("guard_sample")
    for base, variant, count, variant_count in guard_sample:
        lines.append(f"{base}\t{count}\t{variant}\t{variant_count}")
    return "\n".join(lines) + "\n"


def self_test() -> None:
    tokens = {"হুয়াং", "ব্যাং", "ব্যাংক", "রং", "সাভার", "কমি"}
    tokens = {normalize(word) for word in tokens}
    freq = {
        normalize(word): counts
        for word, counts in {
            "হুয়াং": (282, 177),
            "হুয়াংয়ের": (17, 10),
            "হুয়াংএর": (0, 0),
            "ব্যাং": (806, 391),
            "ব্যাংক": (10019, 4000),
            "ব্যাংকে": (605, 457),
            "রং": (3890, 2166),
            "রংয়ের": (318, 219),
            "সাভার": (100, 40),
            "সাভারের": (20, 10),
            "নোং": (1, 1),
            "নোংরা": (386, 327),
            "কমি": (5, 3),
            "কমিটি": (500, 200),
        }.items()
    }
    cases = {
        "হুয়াংয়ের": "হুয়াং",
        "হুয়াংএর": "হুয়াং",
        "ব্যাংকে": "ব্যাংক",
        "রংয়ের": "রং",
        "সাভারের": "সাভার",
        "নোংরা": "নোংরা",
        "কমিটি": "কমিটি",
        "হুয়াং": "হুয়াং",
    }
    failed = False
    for surface, expected in cases.items():
        got = strip_case(normalize(surface), tokens, freq)
        if got != normalize(expected):
            print(f"strip {surface}: got {got}, expected {expected}")
            failed = True
    huang = normalize("হুয়াং")
    if ending_class(huang) != "anus" or ending_class(normalize("ব্যাংক")) != "cons":
        print("ending class mismatch", ending_class(huang), ending_class(normalize("ব্যাংক")))
        failed = True
    edits = one_edits(normalize("সাভার"))
    if normalize("সাভাড়") not in edits:
        print("missing র/ড় edit", edits)
        failed = True
    if failed:
        raise SystemExit(1)
    print("self-test ok")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Add filtered Wikidata names to data/names.txt.")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--fetch-only", action="store_true")
    parser.add_argument("--filter-only", action="store_true")
    parser.add_argument("--freq", type=Path, default=DATA / "generated" / "bnwiki-freq.tsv")
    parser.add_argument("--flags-dir", type=Path, action="append", default=[])
    parser.add_argument("--triage", type=Path)
    parser.add_argument("--checker", type=Path, default=ROOT / "target" / "release" / "bnspell")
    parser.add_argument("--dict", type=Path, default=PACKAGE / "dictionary")
    parser.add_argument("--cache-dir", type=Path, default=DATA / "generated" / "wikidata-cache")
    parser.add_argument("--classes", help="Comma-separated class names to fetch")
    parser.add_argument("--report", type=Path, default=DATA / "generated" / "wikidata-names-report.txt")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if args.self_test:
        self_test()
        return
    only = set(args.classes.split(",")) if args.classes else None
    if not args.filter_only:
        args.cache_dir.mkdir(parents=True, exist_ok=True)
        failures: list[str] = []
        for class_name, slice_name, kind, pattern, country, sizes in jobs(only):
            try:
                fetch_job(args.cache_dir, class_name, slice_name, kind, pattern, country, sizes)
            except (QueryTimeout, QueryError) as error:
                message = f"{class_name}/{slice_name}/{kind}: {error}"
                failures.append(message)
                print(f"FAILED {message}", file=sys.stderr, flush=True)
        if failures:
            (args.cache_dir / "failures.txt").write_text("\n".join(failures) + "\n", encoding="utf-8")
    if args.fetch_only:
        return
    if not args.freq.is_file():
        raise SystemExit(f"frequency file not found: {args.freq}")
    if not args.checker.is_file():
        raise SystemExit(f"checker not found: {args.checker}")
    freq = load_freq(args.freq)
    flags = load_flags(args.flags_dir)
    misspellings = load_misspellings(PACKAGE / "complex-words.txt", args.triage)
    existing = load_existing_data(hand_names(NAMES_PATH.read_text(encoding="utf-8")))
    grouped = load_cache(args.cache_dir)
    kept, per_class, guard_examples = filter_names(
        grouped,
        freq,
        flags,
        misspellings,
        existing,
        args.checker,
        args.dict,
    )
    write_names(kept)
    text = report(kept, per_class, guard_examples)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
