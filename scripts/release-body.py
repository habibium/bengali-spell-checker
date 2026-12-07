#!/usr/bin/env python3
"""Write the GitHub release body for the tag in GITHUB_REF_NAME.

v0.1.0 uses the hand-written changelog section. Later tags keep the git-cliff
notes already written to the output file. Both get the project icon above and the install block below.
"""

import os
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CHANGELOG = ROOT / "CHANGELOG.md"
ICON = "https://raw.githubusercontent.com/habibium/bengali-spell-checker/{tag}/docs/icon.png"
INSTALL = (ROOT / "scripts" / "release-install.md").read_text(encoding="utf-8").strip() + "\n"


def fail(message: str) -> None:
    sys.exit(message)


def extract_section(version: str) -> str:
    lines = CHANGELOG.read_text(encoding="utf-8").splitlines(keepends=True)
    start = None
    heading = f"## [{version}]"
    for index, line in enumerate(lines):
        if line.startswith(heading):
            start = index
            break
    if start is None:
        fail(f"CHANGELOG.md has no {heading} section")
    end = len(lines)
    for index in range(start + 1, len(lines)):
        if lines[index].startswith("## ["):
            end = index
            break
    return "".join(lines[start:end]).strip() + "\n"


def main() -> None:
    if len(sys.argv) != 2:
        fail(f"usage: {sys.argv[0]} release-notes.md")
    tag = os.environ.get("GITHUB_REF_NAME", "")
    if not tag.startswith("v") or tag == "v":
        fail(f"expected GITHUB_REF_NAME to be a v* tag, got {tag!r}")
    version = tag[1:]
    out = pathlib.Path(sys.argv[1])
    if version == "0.1.0":
        notes = extract_section(version)
    else:
        if not out.is_file():
            fail(f"{out} is missing; git-cliff should have written it")
        notes = out.read_text(encoding="utf-8").strip() + "\n"
        if notes.strip() == "":
            fail("git-cliff wrote an empty changelog")
    icon = f'<img src="{ICON.format(tag=tag)}" alt="" width="96" height="96">\n\n'
    out.write_text(icon + notes.rstrip() + "\n\n" + INSTALL, encoding="utf-8")


if __name__ == "__main__":
    main()
