#!/usr/bin/env python3
"""Inject one Bengali misspelling into otherwise accepted words.

Real-word results (the checker still accepts them) are counted and dropped.
The random stream is seeded, and each error type has its own stream, so
editing one type does not reshuffle the others. Requires Python 3.11+.
"""

from __future__ import annotations

import argparse
import json
import random
import re
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path

HASANT = "\u09cd"
NUKTA = "\u09bc"
CHANDRA = "\u0981"
ANUSVARA = "\u0982"
KHANDA_TA = "\u09ce"
YA = "\u09af"
RRA = "\u09a1" + NUKTA  # ড় after NFC
RHA = "\u09a2" + NUKTA  # ঢ় after NFC
YYA = HASANT + YA  # য-ফলা
KSHA = "ক" + HASANT + "ষ"
NGGA = "ঙ" + HASANT + "গ"

# Avro phonetic letters whose usual QWERTY keys are neighbors.
# Digraphs (kh, th, ...) are left out: one key slip would not produce them.
_KEY_LETTER = {
    "b": "ব",
    "c": "চ",
    "d": "দ",
    "f": "ফ",
    "g": "গ",
    "h": "হ",
    "j": "জ",
    "k": "ক",
    "l": "ল",
    "m": "ম",
    "n": "ন",
    "p": "প",
    "r": "র",
    "s": "স",
    "t": "ত",
    "v": "ভ",
    "y": "য",
}
_KEY_NEIGHBOR = {
    "b": "vn",
    "c": "vx",
    "d": "sf",
    "f": "dg",
    "g": "fh",
    "h": "gj",
    "j": "hk",
    "k": "jl",
    "l": "k",
    "m": "n",
    "n": "bm",
    "r": "tf",
    "s": "d",
    "t": "ry",
    "v": "cb",
    "y": "t",
}
ADJACENT: dict[str, tuple[str, ...]] = {}
for _key, _letter in _KEY_LETTER.items():
    _alts = tuple(
        _KEY_LETTER[_neighbor]
        for _neighbor in _KEY_NEIGHBOR.get(_key, "")
        if _neighbor in _KEY_LETTER and _KEY_LETTER[_neighbor] != _letter
    )
    if _alts:
        ADJACENT[_letter] = _alts

TYPES = (
    "i_ii",
    "u_uu",
    "n_nn",
    "sh_ss_s",
    "j_y",
    "anusvara",
    "rra_ra",
    "rha_rha",
    "ya_phala",
    "chandrabindu",
    "khanda_ta",
    "ksha_kha",
    "hasanta",
    "keyboard",
)


def normalize(text: str) -> str:
    """Match the checker's normalize: NFC, then drop joiners.

    NFC decomposes ড় ঢ় য় (composition exclusions), which is what the
    checker compares against.
    """
    folded = unicodedata.normalize("NFC", text)
    return "".join(ch for ch in folded if ch not in "\u200b\u200c\u200d\ufeff")


def is_letter(ch: str) -> bool:
    code = ord(ch)
    return (0x0985 <= code <= 0x09B9) or code in (0x09CE, 0x09DC, 0x09DD, 0x09DF, 0x09F0, 0x09F1)


def is_digit(ch: str) -> bool:
    code = ord(ch)
    return (ch.isascii() and ch.isdigit()) or 0x09E6 <= code <= 0x09EF


def is_run(ch: str) -> bool:
    code = ord(ch)
    return (ch.isascii() and ch.isdigit()) or code in (0x09FF, 0x200C, 0x200D) or 0x0980 <= code <= 0x09F1


def tokenize(text: str) -> list[str]:
    tokens: list[str] = []
    length = len(text)
    index = 0
    while index < length:
        if not is_run(text[index]):
            index += 1
            continue
        end = index + 1
        has_digit = is_digit(text[index])
        has_letter = is_letter(text[index])
        while end < length and is_run(text[end]):
            has_digit = has_digit or is_digit(text[end])
            has_letter = has_letter or is_letter(text[end])
            end += 1
        if has_letter and not has_digit:
            tokens.append(text[index:end])
        index = end
    return tokens


def is_consonant(ch: str) -> bool:
    code = ord(ch)
    return 0x0995 <= code <= 0x09B9


def _replace_one(word: str, positions: list[int], replacer, rng: random.Random) -> str | None:
    if not positions:
        return None
    index = rng.choice(positions)
    return word[:index] + replacer(word[index]) + word[index + 1 :]


def _swap_among(word: str, alphabet: str, rng: random.Random, skip) -> str | None:
    positions = [i for i, ch in enumerate(word) if ch in alphabet and not skip(word, i)]
    if not positions:
        return None
    index = rng.choice(positions)
    choices = [ch for ch in alphabet if ch != word[index]]
    return word[:index] + rng.choice(choices) + word[index + 1 :]


def _not_nukta_base(word: str, index: int) -> bool:
    return index + 1 < len(word) and word[index + 1] == NUKTA


def _is_ya_phala(word: str, index: int) -> bool:
    return word[index] == YA and index > 0 and word[index - 1] == HASANT


def mutate_i_ii(word: str, rng: random.Random) -> str | None:
    return _replace_one(
        word,
        [i for i, ch in enumerate(word) if ch in "িী"],
        lambda ch: "ী" if ch == "ি" else "ি",
        rng,
    )


def mutate_u_uu(word: str, rng: random.Random) -> str | None:
    return _replace_one(
        word,
        [i for i, ch in enumerate(word) if ch in "ুূ"],
        lambda ch: "ূ" if ch == "ু" else "ু",
        rng,
    )


def mutate_n_nn(word: str, rng: random.Random) -> str | None:
    return _swap_among(word, "নণ", rng, lambda word, index: False)


def mutate_sh(word: str, rng: random.Random) -> str | None:
    # Leave the ষ of ক্ষ to the ক্ষ↔খ type.
    def skip(text: str, index: int) -> bool:
        return text[index] == "ষ" and text.startswith(KSHA, max(0, index - 2))

    return _swap_among(word, "শষস", rng, skip)


def mutate_j_y(word: str, rng: random.Random) -> str | None:
    def skip(text: str, index: int) -> bool:
        return _is_ya_phala(text, index) or _not_nukta_base(text, index)

    return _swap_among(word, "জয", rng, skip)


def _find_all(word: str, piece: str) -> list[int]:
    found = []
    start = 0
    while True:
        index = word.find(piece, start)
        if index < 0:
            return found
        found.append(index)
        start = index + len(piece)
    return found


def _replace_span(word: str, start: int, length: int, repl: str) -> str:
    return word[:start] + repl + word[start + length :]


def mutate_anusvara(word: str, rng: random.Random) -> str | None:
    clusters = _find_all(word, NGGA)
    if clusters:
        start = rng.choice(clusters)
        return _replace_span(word, start, len(NGGA), ANUSVARA)
    nga = [i for i, ch in enumerate(word) if ch == "ঙ"]
    if nga:
        index = rng.choice(nga)
        return word[:index] + ANUSVARA + word[index + 1 :]
    anos = [i for i, ch in enumerate(word) if ch == ANUSVARA]
    if not anos:
        return None
    index = rng.choice(anos)
    repl = rng.choice((NGGA, "ঙ"))
    return word[:index] + repl + word[index + 1 :]


def _swap_nukta_letter(word: str, base: str, nukta_form: str, plain: str, rng: random.Random) -> str | None:
    forms = _find_all(word, nukta_form)
    plains = [
        i
        for i, ch in enumerate(word)
        if ch == plain and not (i + 1 < len(word) and word[i + 1] == NUKTA)
    ]
    options: list[tuple[str, int]] = [("drop", i) for i in forms] + [("add", i) for i in plains]
    if not options:
        return None
    kind, index = rng.choice(options)
    if kind == "drop":
        return _replace_span(word, index, len(nukta_form), base)
    return word[: index + 1] + NUKTA + word[index + 1 :]


def mutate_rra(word: str, rng: random.Random) -> str | None:
    # ড় is ড plus nukta, not র plus nukta, so this is a letter swap.
    forms = _find_all(word, RRA)
    ras = [index for index, ch in enumerate(word) if ch == "র"]
    options: list[tuple[str, int]] = [("drop", i) for i in forms] + [("add", i) for i in ras]
    if not options:
        return None
    kind, index = rng.choice(options)
    if kind == "drop":
        return _replace_span(word, index, len(RRA), "র")
    return word[:index] + RRA + word[index + 1 :]


def mutate_rha(word: str, rng: random.Random) -> str | None:
    return _swap_nukta_letter(word, "ঢ", RHA, "ঢ", rng)


def mutate_ya_phala(word: str, rng: random.Random) -> str | None:
    drops = _find_all(word, YYA)
    adds = []
    for index, ch in enumerate(word):
        if not is_consonant(ch):
            continue
        if index > 0 and word[index - 1] == HASANT:
            continue
        if index + 1 < len(word) and word[index + 1] == HASANT:
            continue
        if _not_nukta_base(word, index):
            continue
        adds.append(index)
    options: list[tuple[str, int]] = [("drop", i) for i in drops] + [("add", i) for i in adds]
    if not options:
        return None
    kind, index = rng.choice(options)
    if kind == "drop":
        return _replace_span(word, index, len(YYA), "")
    return word[: index + 1] + YYA + word[index + 1 :]


def mutate_chandrabindu(word: str, rng: random.Random) -> str | None:
    positions = [i for i, ch in enumerate(word) if ch == CHANDRA]
    if not positions:
        return None
    index = rng.choice(positions)
    return word[:index] + word[index + 1 :]


def mutate_khanda(word: str, rng: random.Random) -> str | None:
    khanda = [i for i, ch in enumerate(word) if ch == KHANDA_TA]
    ta = [i for i, ch in enumerate(word) if ch == "ত"]
    options: list[tuple[str, int]] = [("to-ta", i) for i in khanda] + [("to-khanda", i) for i in ta]
    if not options:
        return None
    kind, index = rng.choice(options)
    repl = "ত" if kind == "to-ta" else KHANDA_TA
    return word[:index] + repl + word[index + 1 :]


def mutate_ksha(word: str, rng: random.Random) -> str | None:
    clusters = _find_all(word, KSHA)
    khas = [i for i, ch in enumerate(word) if ch == "খ"]
    options: list[tuple[str, int]] = [("to-kha", i) for i in clusters] + [("to-ksha", i) for i in khas]
    if not options:
        return None
    kind, index = rng.choice(options)
    if kind == "to-kha":
        return _replace_span(word, index, len(KSHA), "খ")
    return word[:index] + KSHA + word[index + 1 :]


def mutate_hasanta(word: str, rng: random.Random) -> str | None:
    positions = [i for i, ch in enumerate(word) if ch == HASANT]
    if not positions:
        return None
    index = rng.choice(positions)
    return word[:index] + word[index + 1 :]


def mutate_keyboard(word: str, rng: random.Random) -> str | None:
    positions = []
    for index, ch in enumerate(word):
        if ch not in ADJACENT:
            continue
        if _not_nukta_base(word, index) or _is_ya_phala(word, index):
            continue
        positions.append(index)
    if not positions:
        return None
    index = rng.choice(positions)
    repl = rng.choice(ADJACENT[word[index]])
    return word[:index] + repl + word[index + 1 :]


MUTATORS = {
    "i_ii": mutate_i_ii,
    "u_uu": mutate_u_uu,
    "n_nn": mutate_n_nn,
    "sh_ss_s": mutate_sh,
    "j_y": mutate_j_y,
    "anusvara": mutate_anusvara,
    "rra_ra": mutate_rra,
    "rha_rha": mutate_rha,
    "ya_phala": mutate_ya_phala,
    "chandrabindu": mutate_chandrabindu,
    "khanda_ta": mutate_khanda,
    "ksha_kha": mutate_ksha,
    "hasanta": mutate_hasanta,
    "keyboard": mutate_keyboard,
}


def snippet(tokens: list[str], index: int) -> str:
    start = max(0, index - 3)
    end = min(len(tokens), index + 3)
    return " ".join(tokens[start:end])


def iter_words(text: str):
    for chunk in re.split(r"[\n।?!]+", text):
        tokens = [normalize(token) for token in tokenize(chunk)]
        tokens = [token for token in tokens if token]
        for index, word in enumerate(tokens):
            if len(word) < 2 or not any(is_letter(ch) for ch in word):
                continue
            yield word, snippet(tokens, index)


def read_text(path: Path) -> str:
    if path.is_dir():
        parts = []
        for file in sorted(path.rglob("*.txt")):
            parts.append(file.read_text(encoding="utf-8"))
        return "\n".join(parts)
    return path.read_text(encoding="utf-8")


def repo_root() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        manifest = parent / "Cargo.toml"
        if manifest.is_file() and "[workspace]" in manifest.read_text(encoding="utf-8"):
            return parent
    return Path.cwd()


def flagged_lines(checker: Path, words: list[str]) -> set[int]:
    """Line numbers (0-based) whose word the checker rejects.

    Suggestions make this the slow part; one process covers the whole batch.
    """
    if not words:
        return set()
    root = repo_root()
    with tempfile.TemporaryDirectory(prefix="bnspell-inject-") as tmp:
        path = Path(tmp) / "words.txt"
        path.write_text("\n".join(words) + "\n", encoding="utf-8")
        result = subprocess.run(
            [
                str(checker),
                "check",
                str(path),
                "--json",
                "--dict",
                str(root / "packages" / "bengali-spell-checker" / "dictionary"),
            ],
            cwd=root,
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
    if result.returncode not in (0, 1):
        sys.stderr.write(result.stderr)
        raise SystemExit(f"checker failed ({result.returncode})")
    # Offsets are bytes. Words are NFC Bengali, so recounting the file is safer
    # than assuming a fixed width.
    raw = ("\n".join(words) + "\n").encode("utf-8")
    line_at_byte = []
    line = 0
    for byte in raw:
        line_at_byte.append(line)
        if byte == 0x0A:
            line += 1
    flagged: set[int] = set()
    for row in result.stdout.splitlines():
        if not row.strip():
            continue
        item = json.loads(row)
        start = int(item["start"])
        if 0 <= start < len(line_at_byte):
            flagged.add(line_at_byte[start])
    return flagged


def accepted_words(checker: Path, words: list[str]) -> set[str]:
    rejected = flagged_lines(checker, words)
    return {word for index, word in enumerate(words) if index not in rejected}


def collect_hosts(text: str) -> dict[str, str]:
    hosts: dict[str, str] = {}
    for word, context in iter_words(text):
        hosts.setdefault(word, context)
    return hosts


def build_pairs(
    hosts: dict[str, str],
    valid: set[str],
    seed: int,
    per_type: int,
    attempts_factor: int,
) -> tuple[list[tuple[str, str, str, str]], dict[str, dict[str, int]]]:
    # Mutations are classified after a second checker pass. Generate first so
    # that pass sees every candidate once.
    pending: list[tuple[str, str, str, str]] = []
    stats: dict[str, dict[str, int]] = {}
    limit = per_type * attempts_factor
    for type_name in TYPES:
        rng = random.Random(f"{seed}:{type_name}")
        mutate = MUTATORS[type_name]
        applicable = [
            word
            for word in sorted(valid)
            if mutate(word, random.Random(f"probe:{type_name}:{word}")) is not None
        ]
        rng.shuffle(applicable)
        produced = 0
        for word in applicable:
            if produced >= limit:
                break
            # A fresh stream per word keeps the chosen edit independent of how
            # many hosts were skipped earlier in the shuffle.
            mutated = mutate(word, random.Random(f"{seed}:{type_name}:{word}"))
            if mutated is None:
                continue
            mutated = normalize(mutated)
            if not mutated or mutated == word:
                continue
            produced += 1
            pending.append((type_name, word, mutated, hosts[word]))
        stats[type_name] = {
            "hosts_available": len(applicable),
            "generated": produced,
            "kept": 0,
            "real_word": 0,
        }
    return pending, stats


def classify(
    pending: list[tuple[str, str, str, str]],
    checker: Path,
    per_type: int,
    stats: dict[str, dict[str, int]],
) -> tuple[list[tuple[str, str, str, str]], list[tuple[str, str, str, str]]]:
    unique: list[str] = []
    seen: set[str] = set()
    for _type_name, _original, mutated, _context in pending:
        if mutated not in seen:
            seen.add(mutated)
            unique.append(mutated)
    still_words = accepted_words(checker, unique)
    kept: list[tuple[str, str, str, str]] = []
    real: list[tuple[str, str, str, str]] = []
    kept_count = {name: 0 for name in TYPES}
    seen_pair: set[tuple[str, str, str]] = set()
    for row in pending:
        type_name, original, mutated, _context = row
        key = (type_name, original, mutated)
        if key in seen_pair:
            continue
        seen_pair.add(key)
        if mutated in still_words:
            stats[type_name]["real_word"] += 1
            real.append(row)
            continue
        if kept_count[type_name] >= per_type:
            continue
        kept_count[type_name] += 1
        stats[type_name]["kept"] += 1
        kept.append(row)
    return kept, real


def write_tsv(path: Path, rows: list[tuple[str, str, str, str]]) -> None:
    lines = ["type\toriginal\tinjected\tcontext"]
    for type_name, original, injected, context in rows:
        lines.append("\t".join((type_name, original, injected, context.replace("\t", " "))))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Inject one realistic Bengali misspelling per sample.")
    parser.add_argument("text", type=Path, help="UTF-8 text file, or a directory of .txt files")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--per-type", type=int, default=40)
    parser.add_argument("--attempts-factor", type=int, default=6, help="candidates examined per kept sample")
    parser.add_argument("--checker", type=Path, required=True, help="path to bnspell")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--skip-out", type=Path, help="real-word collisions")
    args = parser.parse_args()
    if args.per_type < 1:
        raise SystemExit("--per-type must be positive")
    checker = args.checker.resolve()
    if not checker.is_file():
        raise SystemExit(f"checker not found: {checker}")
    hosts = collect_hosts(read_text(args.text))
    ordered = sorted(hosts)
    valid = accepted_words(checker, ordered)
    pending, stats = build_pairs(hosts, valid, args.seed, args.per_type, args.attempts_factor)
    kept, real = classify(pending, checker, args.per_type, stats)
    write_tsv(args.out, kept)
    if args.skip_out:
        write_tsv(args.skip_out, real)
    print("type\tkept\treal_word\tgenerated\thosts_available")
    for type_name in TYPES:
        row = stats[type_name]
        print(
            f"{type_name}\t{row['kept']}\t{row['real_word']}\t{row['generated']}\t{row['hosts_available']}"
        )
    print(f"valid_host_words\t{len(valid)}")
    print(f"kept_total\t{len(kept)}")
    print(f"real_word_total\t{len(real)}")


if __name__ == "__main__":
    main()
