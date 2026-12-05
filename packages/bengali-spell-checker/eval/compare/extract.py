"""Extract one verified archive into a new directory. Paths that escape the directory are rejected."""

import sys
import tarfile
import zipfile
from pathlib import Path


def destination(root: Path, name: str) -> Path:
    target = (root / name).resolve()
    if target != root and not str(target).startswith(str(root) + "/"):
        raise SystemExit(f"unsafe path: {name}")
    return target


def extract_zip(src: Path, root: Path) -> None:
    with zipfile.ZipFile(src) as archive:
        for info in archive.infolist():
            target = destination(root, info.filename)
            if info.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(info) as incoming, target.open("wb") as outgoing:
                outgoing.write(incoming.read())


def extract_tar(src: Path, root: Path) -> None:
    with tarfile.open(src) as archive:
        archive.extractall(root, filter="data")


def main() -> None:
    kind, src_text, dest_text = sys.argv[1:]
    src = Path(src_text)
    root = Path(dest_text).resolve()
    root.parent.mkdir(parents=True, exist_ok=True)
    root.mkdir()
    if kind == "zip":
        extract_zip(src, root)
    elif kind == "tar":
        extract_tar(src, root)
    else:
        raise SystemExit(f"unknown archive kind: {kind}")


if __name__ == "__main__":
    main()
