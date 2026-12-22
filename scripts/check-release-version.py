#!/usr/bin/env python3
"""Fail unless the tag version matches every package this release publishes."""

import json
import os
import pathlib
import re
import sys

TAG = os.environ.get("GITHUB_REF_NAME", "")
if not TAG.startswith("v") or TAG == "v":
    sys.exit(f"expected a v* tag, got {TAG!r}")
VERSION = TAG[1:]
if re.fullmatch(r"\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?", VERSION) is None:
    sys.exit(f"tag version is not semver: {VERSION}")

ROOT = pathlib.Path(__file__).resolve().parents[1]


def fail(message: str) -> None:
    sys.exit(message)


def json_version(path: str) -> str:
    return json.loads((ROOT / path).read_text(encoding="utf-8"))["version"]


def section_version(path: str, section: str) -> str:
    in_section = False
    for line in (ROOT / path).read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if stripped.startswith("[") and stripped.endswith("]"):
            in_section = stripped == section
            continue
        if not in_section:
            continue
        if stripped == "version.workspace = true":
            return section_version("Cargo.toml", "[workspace.package]")
        if line.startswith("version = "):
            return line.split('"')[1]
    fail(f"no version in {path} {section}")
    return ""


def cargo_version(path: str) -> str:
    return section_version(path, "[package]")


def workspace_version(_path: str) -> str:
    return section_version("Cargo.toml", "[workspace.package]")


PATH_DEPS = (
    "crates/bnspell-cli/Cargo.toml",
    "crates/bnspell-api/Cargo.toml",
    "crates/bengali-spell-checker-wasm/Cargo.toml",
    "crates/bengali-spell-checker-android/Cargo.toml",
)

CHECKS = {
    "packages/bengali-spell-checker/package.json": json_version,
    "apps/vscode/package.json": json_version,
    "apps/browser-extension/package.json": json_version,
    "Cargo.toml": workspace_version,
    "crates/bengali-spell-checker/Cargo.toml": cargo_version,
    "crates/bnspell-cli/Cargo.toml": cargo_version,
    "crates/bnspell-api/Cargo.toml": cargo_version,
    "crates/bengali-spell-checker-wasm/Cargo.toml": cargo_version,
    "crates/bengali-spell-checker-android/Cargo.toml": cargo_version,
}

for path, read in CHECKS.items():
    got = read(path)
    if got != VERSION:
        fail(f"{path} is {got}, tag is {VERSION}")

for path in PATH_DEPS:
    for line in (ROOT / path).read_text(encoding="utf-8").splitlines():
        if "path = " not in line or 'version = "' not in line:
            continue
        got = line.split('version = "', 1)[1].split('"', 1)[0]
        if got != VERSION:
            fail(f"{path} path dependency is {got}, tag is {VERSION}")

print(f"release version {VERSION}")
