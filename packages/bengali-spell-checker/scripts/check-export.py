"""Check the files written by `pnpm export:dictionary` with the real hunspell command.

Usage: python3 -I scripts/check-export.py <dir>
"""

import json
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ACCEPT = [
    "বাংলাদেশের",
    "শূন্য",
    "মুহূর্তে",
    "কম্পিউটার",
    "ঢাকা\u09df",  # precomposed U+09DF, folded by ICONV
    "উত্\u200dস",  # ত্ + ZWJ is khanda ta
    "আদর্শভিত্তিক",  # compound
    "শ্রেণী",  # older spelling, accepted by default
]
REJECT = ["শুন্য", "মুহুর্তে", "কম্পিউটর", "পোষাক", "উঠেছস"]
SUGGEST = {"শুন্য": "শূন্য", "মুহুর্তে": "মুহূর্তে", "কম্পিউটর": "কম্পিউটার"}
LICENSES = {"LICENSE", "NOTICE.txt", "licenses/bn_BD/COPYING", "licenses/bn_BD/Copyright", "licenses/bn_BD/README-bn_BD.txt"}

errors: list[str] = []


def fail(message: str) -> None:
    errors.append(message)


def names(archive: Path) -> set[str]:
    with zipfile.ZipFile(archive) as z:
        bad = z.testzip()
        if bad:
            fail(f"{archive.name}: corrupt member {bad}")
        return set(z.namelist())


def need(archive: Path, members: set[str]) -> None:
    missing = sorted(members - names(archive))
    if missing:
        fail(f"{archive.name}: missing {', '.join(missing)}")


def hunspell(base: Path, words: list[str]) -> tuple[list[str], str]:
    result = subprocess.run(
        ["hunspell", "-d", str(base), "-a"],
        input="\n".join(words) + "\n",
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if result.returncode != 0:
        fail(f"hunspell exited with {result.returncode}: {result.stderr.strip()}")
    lines = [line for line in result.stdout.split("\n")[1:] if line]
    return lines, result.stderr


def check_hunspell(out: Path, tmp: Path) -> None:
    archive = out / "bn_BD-hunspell.zip"
    need(archive, {"bn_BD.aff", "bn_BD.dic", "README.txt"} | LICENSES)
    with zipfile.ZipFile(archive) as z:
        z.extractall(tmp)
    words = ACCEPT + REJECT
    lines, stderr = hunspell(tmp / "bn_BD", words)
    if stderr.strip():
        fail(f"hunspell printed warnings:\n{stderr.strip()}")
    if len(lines) != len(words):
        fail(f"hunspell split the input into {len(lines)} tokens, expected {len(words)}: {lines}")
        return
    for word, line in zip(words, lines):
        ok = line[0] in "*+-"
        if word in ACCEPT and not ok:
            fail(f"hunspell rejects {word!r}: {line}")
        if word in REJECT and ok:
            fail(f"hunspell accepts {word!r}")
        if word in SUGGEST:
            offered = line.split(": ", 1)[1].split(", ") if ": " in line else []
            if SUGGEST[word] not in offered[:5]:
                fail(f"{SUGGEST[word]} is not in the top five hunspell suggestions for {word}: {offered}")


def check_oxt(out: Path) -> None:
    archive = out / "bn_BD.oxt"
    need(archive, {"META-INF/manifest.xml", "description.xml", "dictionaries.xcu", "dictionaries/bn_BD.aff", "dictionaries/bn_BD.dic"} | LICENSES)
    with zipfile.ZipFile(archive) as z:
        members = set(z.namelist())
        for name in ("META-INF/manifest.xml", "description.xml", "dictionaries.xcu"):
            try:
                root = ET.fromstring(z.read(name))
            except ET.ParseError as error:
                fail(f"bn_BD.oxt {name}: {error}")
                continue
            if name == "dictionaries.xcu":
                for value in root.iter("value"):
                    for location in (value.text or "").split():
                        if location.startswith("%origin%/") and location.removeprefix("%origin%/") not in members:
                            fail(f"bn_BD.oxt: dictionaries.xcu points at missing {location}")


def check_xpi(out: Path) -> None:
    archive = out / "bn_BD-firefox-unsigned.xpi"
    with zipfile.ZipFile(archive) as z:
        manifest = json.loads(z.read("manifest.json"))
        members = set(z.namelist())
    if not manifest.get("browser_specific_settings", {}).get("gecko", {}).get("id"):
        fail("xpi: manifest.json has no gecko id")
    for path in manifest.get("dictionaries", {}).values():
        if path not in members or path.removesuffix(".dic") + ".aff" not in members:
            fail(f"xpi: {path} or its .aff is missing")


def check_words(out: Path) -> None:
    archive = out / "bn_BD-words.zip"
    need(archive, {"bn_BD-words.txt", "bn_BD-words-common.txt", "README.txt"} | LICENSES)
    with zipfile.ZipFile(archive) as z:
        for name in ("bn_BD-words.txt", "bn_BD-words-common.txt"):
            text = z.read(name).decode("utf-8")
            lines = text.split("\n")
            if text.startswith("\ufeff") or "\r" in text or lines[-1] != "" or "" in lines[:-1]:
                fail(f"{name}: expected one word per line, LF endings, no BOM")
            if len(set(lines)) != len(lines):
                fail(f"{name}: duplicate lines")
            if "শূন্য" not in lines:
                fail(f"{name}: শূন্য is missing")


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    out = Path(sys.argv[1])
    with tempfile.TemporaryDirectory() as tmp:
        check_hunspell(out, Path(tmp))
    check_oxt(out)
    check_xpi(out)
    check_words(out)
    for message in errors:
        print(message, file=sys.stderr)
    if not errors:
        print(f"{out}: hunspell, oxt, xpi and word lists look right")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
