"""JSON-line adapter. python -I -u worker.py <engine> [args]."""

import contextlib
import ctypes
import importlib.metadata
import io
import json
import sys
import time
from typing import Protocol


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


class Checker(Protocol):
    detail: str

    def correct(self, word: str) -> tuple[bool, float]: ...

    def suggest(self, word: str, limit: int) -> tuple[list[str], float]: ...


class Hunspell:
    def __init__(self, aff: str, dic: str) -> None:
        lib = None
        for name in ("libhunspell.so", "libhunspell-1.7.so.0", "libhunspell-1.7.so"):
            try:
                lib = ctypes.CDLL(name)
                break
            except OSError:
                continue
        if lib is None:
            raise OSError("libhunspell was not found")
        lib.Hunspell_create.argtypes = [ctypes.c_char_p, ctypes.c_char_p]
        lib.Hunspell_create.restype = ctypes.c_void_p
        lib.Hunspell_spell.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
        lib.Hunspell_spell.restype = ctypes.c_int
        lib.Hunspell_suggest.argtypes = [
            ctypes.c_void_p,
            ctypes.POINTER(ctypes.POINTER(ctypes.c_char_p)),
            ctypes.c_char_p,
        ]
        lib.Hunspell_suggest.restype = ctypes.c_int
        lib.Hunspell_free_list.argtypes = [
            ctypes.c_void_p,
            ctypes.POINTER(ctypes.POINTER(ctypes.c_char_p)),
            ctypes.c_int,
        ]
        lib.Hunspell_get_library_version.restype = ctypes.c_char_p
        handle = lib.Hunspell_create(aff.encode(), dic.encode())
        if not handle:
            raise RuntimeError("Hunspell_create failed")
        self.lib = lib
        self.handle = handle
        version = lib.Hunspell_get_library_version().decode()
        self.detail = f"libhunspell {version}"

    def correct(self, word: str) -> tuple[bool, float]:
        started = time.perf_counter()
        ok = bool(self.lib.Hunspell_spell(self.handle, word.encode()))
        return ok, (time.perf_counter() - started) * 1000

    def suggest(self, word: str, limit: int) -> tuple[list[str], float]:
        # The list is allocated by the library; free the full count, not just the slice we keep.
        slst = ctypes.POINTER(ctypes.c_char_p)()
        started = time.perf_counter()
        count = self.lib.Hunspell_suggest(self.handle, ctypes.byref(slst), word.encode())
        elapsed = (time.perf_counter() - started) * 1000
        words: list[str] = []
        if count > 0:
            words = [slst[i].decode() for i in range(min(count, limit))]
            self.lib.Hunspell_free_list(self.handle, ctypes.byref(slst), count)
        return words, elapsed


class Aspell:
    def __init__(self, library: str, dict_dir: str, data_dir: str, home: str) -> None:
        lib = ctypes.CDLL(library)
        lib.new_aspell_config.restype = ctypes.c_void_p
        lib.aspell_config_replace.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]
        lib.new_aspell_speller.argtypes = [ctypes.c_void_p]
        lib.new_aspell_speller.restype = ctypes.c_void_p
        lib.aspell_error_number.argtypes = [ctypes.c_void_p]
        lib.aspell_error_number.restype = ctypes.c_uint
        lib.aspell_error_message.argtypes = [ctypes.c_void_p]
        lib.aspell_error_message.restype = ctypes.c_char_p
        lib.to_aspell_speller.argtypes = [ctypes.c_void_p]
        lib.to_aspell_speller.restype = ctypes.c_void_p
        lib.aspell_speller_check.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
        lib.aspell_speller_check.restype = ctypes.c_int
        lib.aspell_speller_suggest.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
        lib.aspell_speller_suggest.restype = ctypes.c_void_p
        lib.aspell_word_list_elements.argtypes = [ctypes.c_void_p]
        lib.aspell_word_list_elements.restype = ctypes.c_void_p
        lib.aspell_string_enumeration_next.argtypes = [ctypes.c_void_p]
        lib.aspell_string_enumeration_next.restype = ctypes.c_char_p
        lib.delete_aspell_string_enumeration.argtypes = [ctypes.c_void_p]
        config = lib.new_aspell_config()
        personal = f"{home}/personal.pws"
        open(personal, "wb").close()
        for key, value in (
            ("lang", "bn"),
            ("encoding", "utf-8"),
            ("master", "bn"),
            ("dict-dir", dict_dir),
            ("data-dir", data_dir),
            ("home-dir", home),
            ("personal", personal),
        ):
            lib.aspell_config_replace(config, key.encode(), value.encode())
        error = lib.new_aspell_speller(config)
        if lib.aspell_error_number(error):
            message = lib.aspell_error_message(error).decode()
            raise RuntimeError(message)
        self.lib = lib
        self.speller = lib.to_aspell_speller(error)
        self.detail = "aspell bn"

    def correct(self, word: str) -> tuple[bool, float]:
        started = time.perf_counter()
        ok = bool(self.lib.aspell_speller_check(self.speller, word.encode(), -1))
        return ok, (time.perf_counter() - started) * 1000

    def suggest(self, word: str, limit: int) -> tuple[list[str], float]:
        started = time.perf_counter()
        word_list = self.lib.aspell_speller_suggest(self.speller, word.encode(), -1)
        enumeration = self.lib.aspell_word_list_elements(word_list)
        words: list[str] = []
        while len(words) < limit:
            item = self.lib.aspell_string_enumeration_next(enumeration)
            if not item:
                break
            words.append(item.decode())
        self.lib.delete_aspell_string_enumeration(enumeration)
        return words, (time.perf_counter() - started) * 1000


class Bnlp:
    def __init__(self) -> None:
        from bnlp import BengaliSpellChecker

        self.checker = BengaliSpellChecker()
        package = importlib.metadata.version("bnlp-toolkit")
        words = self.checker._sym_spell.word_count  # entry count, so a failed load is visible
        self.detail = f"bnlp-toolkit {package}, symspellpy {importlib.metadata.version('symspellpy')}, {words} dictionary entries"

    def correct(self, word: str) -> tuple[bool, float]:
        started = time.perf_counter()
        ok = bool(self.checker.is_correct(word))
        return ok, (time.perf_counter() - started) * 1000

    def suggest(self, word: str, limit: int) -> tuple[list[str], float]:
        started = time.perf_counter()
        pairs = self.checker.suggestions(word, max_suggestions=limit)
        return [term for term, _distance in pairs], (time.perf_counter() - started) * 1000


class Bhashabid:
    def __init__(self) -> None:
        from bhashabid import get_default_lexicon

        self.lexicon = get_default_lexicon()
        # The packaged list is what makes this a checker; the seed list alone is a few dozen words.
        count = len(self.lexicon._vocab)
        if count < 70000:
            raise RuntimeError(f"bhashabid loaded {count} words; the packaged lexicon was not found")
        self.detail = f"bhashabid {importlib.metadata.version('bhashabid')}, {count} lexicon entries"

    def correct(self, word: str) -> tuple[bool, float]:
        started = time.perf_counter()
        ok = bool(self.lexicon.is_known(word))
        return ok, (time.perf_counter() - started) * 1000

    def suggest(self, word: str, limit: int) -> tuple[list[str], float]:
        started = time.perf_counter()
        words = self.lexicon.suggest_corrections(word, max_suggestions=limit)
        return list(words), (time.perf_counter() - started) * 1000


def load(argv: list[str]) -> Checker:
    engine = argv[1]
    if engine == "hunspell":
        return Hunspell(argv[2], argv[3])
    if engine == "aspell":
        return Aspell(argv[2], argv[3], argv[4], argv[5])
    if engine == "bnlp":
        return Bnlp()
    if engine == "bhashabid":
        return Bhashabid()
    raise RuntimeError(f"unknown engine {engine}")


def main() -> int:
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    # Importing bnlp prints to stdout when NLTK data is missing. Keep that off the protocol.
    sink = io.StringIO()
    with contextlib.redirect_stdout(sink):
        checker = load(sys.argv)
    noise = sink.getvalue().strip()
    if noise:
        sys.stderr.write(noise + "\n")
    emit({"ready": True, "detail": checker.detail})
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        request = json.loads(line)
        ident = request.get("id")
        try:
            op = request["op"]
            if op == "correct":
                ok, elapsed = checker.correct(request["word"])
                emit({"id": ident, "correct": ok, "ms": elapsed})
            elif op == "suggest":
                words, elapsed = checker.suggest(request["word"], int(request.get("limit", 10)))
                emit({"id": ident, "suggestions": words, "ms": elapsed})
            elif op == "close":
                emit({"id": ident, "closed": True})
                return 0
            else:
                emit({"id": ident, "error": f"unknown op {op}"})
        except Exception as exc:
            emit({"id": ident, "error": f"{type(exc).__name__}: {exc}"})
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except BrokenPipeError:
        raise SystemExit(0)
    except Exception as exc:
        emit({"ready": False, "error": f"{type(exc).__name__}: {exc}"})
        raise SystemExit(1)
