"""Stream a Bengali Wikipedia articles dump into a word-frequency TSV.

Usage: python3 -I tools/wiki_frequency.py DUMP.xml.bz2 -o bnwiki-freq.tsv
"""

from __future__ import annotations

import argparse
import bz2
import html
import re
import sys
import time
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

# Same classes as packages/bengali-spell-checker/src/tokenize.ts and normalize.ts.
# U+09F2–U+09FE are signs, so U+09FF sits outside the ঀ–ৱ range.
_RUN_RE = re.compile(r"[0-9\u0980-\u09F1\u09FF\u200C\u200D]+")
_DIGIT_RE = re.compile(r"[0-9\u09E6-\u09EF]")
_LETTER_RE = re.compile(r"[\u0985-\u09B9\u09CE\u09DC-\u09DF\u09F0\u09F1]")
_INVISIBLE_RE = re.compile(r"[\u200B-\u200D\uFEFF]")

# bnwiki file/media/category names plus English canonicals and the Image alias.
_FILE_CAT_PREFIXES = frozenset(
    unicodedata.normalize("NFC", name).casefold()
    for name in ("File", "Image", "Media", "Category", "চিত্র", "মিডিয়া", "বিষয়শ্রেণী")
)

_NOWIKI_RE = re.compile(r"<nowiki\b[^>]*/\s*>|<nowiki\b[^>]*>(.*?)</nowiki>", re.I | re.S)
_COMMENT_RE = re.compile(r"<!--.*?-->|<!--.*\Z", re.S)
_BLOCK_RE = re.compile(
    r"<(script|style|math|gallery|syntaxhighlight|source|timeline|score)\b[^>]*>.*?</\1\s*>",
    re.I | re.S,
)
_REF_RE = re.compile(r"<ref\b[^>]*/\s*>|<ref\b[^>]*>.*?</ref\s*>", re.I | re.S)
_INCLUDEONLY_RE = re.compile(r"<includeonly\b[^>]*>.*?</includeonly\s*>", re.I | re.S)
_HTML_TABLE_RE = re.compile(r"<table\b[^>]*>.*?</table\s*>", re.I | re.S)
_TAG_RE = re.compile(r"</?[A-Za-z][^>]*>")
_QUOTES_RE = re.compile(r"'{2,}")
_MAGIC_RE = re.compile(r"__[A-Za-z_\u0980-\u09FF]+__")
_PLACEHOLDER_RE = re.compile("\ue000(\\d+)\ue001")
_REDIRECT_LEAD_RE = re.compile(
    r"^\s*#(redirect|পুনর্নির্দেশ|পুনঃর্নির্দেশ|পুনঃনির্দেশ|পুননির্দেশ)\b",
    re.I,
)


def _is_external(inner: str) -> bool:
    if inner.startswith("//"):
        return True
    head = inner[:8].lower()
    return (
        head.startswith("http://")
        or head.startswith("https://")
        or head.startswith("ftp://")
        or head.startswith("mailto:")
    )


def _is_file_or_category(target: str) -> bool:
    title = target.strip()
    if title.startswith(":"):
        title = title[1:].lstrip()
    hash_at = title.find("#")
    if hash_at != -1:
        title = title[:hash_at]
    title = unicodedata.normalize("NFC", title.strip())
    colon = title.find(":")
    if colon <= 0:
        return False
    prefix = title[:colon].strip().replace("_", " ").casefold()
    return prefix in _FILE_CAT_PREFIXES


def _strip_templates(text: str) -> str:
    # A stray "{{" must not swallow the rest of the article.
    if "{{" not in text:
        return text
    out: list[str] = []
    i = 0
    n = len(text)
    while True:
        j = text.find("{{", i)
        if j < 0:
            out.append(text[i:])
            break
        out.append(text[i:j])
        depth = 0
        k = j
        closed = False
        while k < n:
            opener = text.find("{", k)
            closer = text.find("}", k)
            if opener < 0 and closer < 0:
                break
            if closer < 0 or (opener >= 0 and opener < closer):
                depth += 1
                k = opener + 1
            else:
                depth -= 1
                k = closer + 1
                if depth == 0:
                    closed = True
                    break
        if not closed:
            out.append("{{")
            i = j + 2
            continue
        out.append(" ")
        i = k
    return "".join(out)


def _strip_tables(text: str) -> str:
    if "{|" not in text:
        return text
    out: list[str] = []
    i = 0
    n = len(text)
    while True:
        j = text.find("{|", i)
        if j < 0:
            out.append(text[i:])
            break
        out.append(text[i:j])
        depth = 1
        k = j + 2
        closed = False
        while k < n:
            opener = text.find("{|", k)
            closer = text.find("|}", k)
            if closer < 0:
                break
            if opener != -1 and opener < closer:
                depth += 1
                k = opener + 2
            else:
                depth -= 1
                k = closer + 2
                if depth == 0:
                    closed = True
                    break
        if not closed:
            out.append("{|")
            i = j + 2
            continue
        out.append(" ")
        i = k
    return "".join(out)


def _match_wikilink(text: str, i: int) -> tuple[int, str]:
    depth = 1
    j = i + 2
    n = len(text)
    while j < n:
        opener = text.find("[[", j)
        closer = text.find("]]", j)
        if closer < 0:
            return -1, ""
        if opener != -1 and opener < closer:
            depth += 1
            j = opener + 2
        else:
            depth -= 1
            j = closer + 2
            if depth == 0:
                return j, text[i + 2 : j - 2]
    return -1, ""


def _render_wikilink(inner: str) -> str:
    pipe = inner.find("|")
    if pipe == -1:
        target, display = inner, None
    else:
        target, display = inner[:pipe], inner[pipe + 1 :]
    if _is_file_or_category(target):
        return " "
    if display is not None:
        return display
    title = target.strip()
    if title.startswith(":"):
        title = title[1:].lstrip()
    return title.replace("_", " ")


def _convert_links(text: str, depth: int = 0) -> str:
    # Nested captions are shallow; a depth cap keeps a broken page from recursing forever.
    if depth > 32 or "[" not in text:
        return text
    out: list[str] = []
    i = 0
    n = len(text)
    while i < n:
        j = text.find("[", i)
        if j < 0:
            out.append(text[i:])
            break
        if j > i:
            out.append(text[i:j])
        if j + 1 < n and text[j + 1] == "[":
            end, inner = _match_wikilink(text, j)
            if end < 0:
                out.append(text[j:])
                break
            out.append(_render_wikilink(_convert_links(inner, depth + 1)))
            i = end
            continue
        end = text.find("]", j + 1)
        if end < 0:
            out.append(text[j:])
            break
        inner = text[j + 1 : end]
        if _is_external(inner):
            space = inner.find(" ")
            if space != -1:
                display = inner[space + 1 :].strip()
                if display:
                    out.append(display)
            i = end + 1
            continue
        out.append("[")
        i = j + 1
    return "".join(out)


def strip_markup(text: str) -> str:
    nowiki: list[str] = []

    def _save_nowiki(match: re.Match[str]) -> str:
        nowiki.append(match.group(1) or "")
        return f"\ue000{len(nowiki) - 1}\ue001"

    text = _NOWIKI_RE.sub(_save_nowiki, text)
    text = _COMMENT_RE.sub(" ", text)
    text = _BLOCK_RE.sub(" ", text)
    text = _REF_RE.sub(" ", text)
    text = _INCLUDEONLY_RE.sub(" ", text)
    text = _HTML_TABLE_RE.sub(" ", text)
    text = _strip_templates(text)
    text = _strip_tables(text)
    text = _convert_links(text)
    text = _TAG_RE.sub(" ", text)
    text = _QUOTES_RE.sub("", text)
    text = _MAGIC_RE.sub(" ", text)

    def _restore_nowiki(match: re.Match[str]) -> str:
        return html.unescape(nowiki[int(match.group(1))])

    text = _PLACEHOLDER_RE.sub(_restore_nowiki, text)
    text = html.unescape(text)
    text = _TAG_RE.sub(" ", text)
    return text


def tokenize(text: str) -> list[str]:
    words: list[str] = []
    for match in _RUN_RE.finditer(text):
        word = match.group(0)
        if _DIGIT_RE.search(word) or not _LETTER_RE.search(word):
            continue
        normalized = _INVISIBLE_RE.sub("", unicodedata.normalize("NFC", word))
        if normalized:
            words.append(normalized)
    return words


def _open_dump(path: Path):
    if path.suffix == ".bz2":
        return bz2.open(path, "rb")
    return path.open("rb")


def iter_articles(path: Path):
    with _open_dump(path) as source:
        context = ET.iterparse(source, events=("start", "end"))
        _, root = next(context)
        xmlns = root.tag.split("}", 1)[0] + "}" if root.tag.startswith("{") else ""
        page_tag = xmlns + "page"
        ns_tag = xmlns + "ns"
        redirect_tag = xmlns + "redirect"
        revision_tag = xmlns + "revision"
        text_tag = xmlns + "text"
        for event, elem in context:
            if event != "end" or elem.tag != page_tag:
                continue
            ns_el = elem.find(ns_tag)
            is_redirect = elem.find(redirect_tag) is not None
            revision = elem.find(revision_tag)
            text_el = revision.find(text_tag) if revision is not None else None
            text = text_el.text if text_el is not None and text_el.text else ""
            namespace = (ns_el.text or "").strip() if ns_el is not None else ""
            elem.clear()
            root.clear()
            if namespace != "0" or is_redirect or _REDIRECT_LEAD_RE.match(text):
                continue
            yield text


def add_article(text: str, stats: dict[str, list[int]]) -> int:
    words = tokenize(strip_markup(text))
    if not words:
        return 0
    seen: set[str] = set()
    for word in words:
        slot = stats.get(word)
        if slot is None:
            stats[word] = [1, 1]
            seen.add(word)
            continue
        slot[0] += 1
        if word not in seen:
            seen.add(word)
            slot[1] += 1
    return len(words)


def write_tsv(path: Path, stats: dict[str, list[int]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    order = sorted(stats, key=lambda word: (-stats[word][0], word))
    try:
        with temporary.open("w", encoding="utf-8", newline="\n") as handle:
            for word in order:
                count, doc_count = stats[word]
                handle.write(f"{word}\t{count}\t{doc_count}\n")
        temporary.replace(path)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dump", type=Path, help="pages-articles XML dump (.xml or .xml.bz2)")
    parser.add_argument("-o", "--output", type=Path, required=True)
    args = parser.parse_args()

    stats: dict[str, list[int]] = {}
    articles = 0
    tokens = 0
    started = time.perf_counter()
    for text in iter_articles(args.dump):
        tokens += add_article(text, stats)
        articles += 1
        if articles % 2000 == 0:
            elapsed = time.perf_counter() - started
            print(
                f"... {articles} articles, {tokens} tokens, {len(stats)} words, {elapsed:.0f}s",
                file=sys.stderr,
                flush=True,
            )
    write_tsv(args.output, stats)
    print(f"articles\t{articles}")
    print(f"tokens\t{tokens}")
    print(f"distinct\t{len(stats)}")


if __name__ == "__main__":
    main()
