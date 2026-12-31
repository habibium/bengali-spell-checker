#!/usr/bin/env python3
"""Prepend the next changelog section, bump versions, and commit.

Does not tag or push. Requires git-cliff 2.14.2 or newer.
"""

import argparse
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
VERSION_RE = re.compile(r"\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?\Z")
PACKAGE_JSONS = (
    "packages/bengali-spell-checker/package.json",
    "apps/vscode/package.json",
    "apps/browser-extension/package.json",
)
PATH_DEP_FILES = (
    "crates/bnspell-cli/Cargo.toml",
    "crates/bnspell-api/Cargo.toml",
    "crates/bengali-spell-checker-wasm/Cargo.toml",
    "crates/bengali-spell-checker-android/Cargo.toml",
)
LOCK_PACKAGES = (
    "bengali-spell-checker",
    "bengali-spell-checker-android",
    "bengali-spell-checker-wasm",
    "bnspell-api",
    "bnspell-cli",
)
MIN_GIT_CLIFF = (2, 14, 2)


def fail(message: str) -> None:
    sys.exit(message)


def run(args: list[str], *, capture: bool = False) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        args,
        cwd=ROOT,
        text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )
    if result.returncode != 0:
        detail = ""
        if capture:
            detail = (result.stderr or result.stdout or "").strip()
        fail(detail or f"command failed: {' '.join(args)}")
    return result


def require_git_cliff() -> None:
    try:
        result = run(["git", "cliff", "--version"], capture=True)
    except (OSError, subprocess.CalledProcessError) as err:
        fail(f"git-cliff {'.'.join(map(str, MIN_GIT_CLIFF))} or newer is required ({err})")
    match = re.search(r"(\d+)\.(\d+)\.(\d+)", result.stdout)
    if match is None:
        fail(f"could not parse git-cliff version: {result.stdout.strip()}")
    found = tuple(int(part) for part in match.groups())
    if found < MIN_GIT_CLIFF:
        found_text = ".".join(map(str, found))
        need = ".".join(map(str, MIN_GIT_CLIFF))
        fail(f"git-cliff {found_text} is older than {need}")


def previous_release_tag() -> str:
    result = run(["git", "tag", "-l", "v[0-9]*"], capture=True)
    tags = [line for line in result.stdout.splitlines() if line]
    if not tags:
        fail("no v* tag exists yet. v0.1.0 is tagged by hand; its changelog section stays as written")
    described = run(
        ["git", "describe", "--tags", "--abbrev=0", "--match", "v[0-9]*"],
        capture=True,
    )
    return described.stdout.strip()


def changelog_section(tag: str) -> str:
    result = run(
        ["git", "cliff", "--offline", "--unreleased", "--tag", tag, "--strip", "all"],
        capture=True,
    )
    return result.stdout


def prepend_changelog(tag: str) -> None:
    run(["git", "cliff", "--offline", "--unreleased", "--tag", tag, "--prepend", "CHANGELOG.md"])


def replace_version_line(text: str, version: str, *, section: str) -> str:
    lines = text.splitlines(keepends=True)
    in_section = False
    found = False
    out: list[str] = []
    for line in lines:
        stripped = line.strip()
        if stripped.startswith("[") and stripped.endswith("]"):
            in_section = stripped == section
        elif in_section and not found and line.startswith("version = "):
            newline = "\n" if line.endswith("\n") else ""
            line = f'version = "{version}"{newline}'
            found = True
        out.append(line)
    if not found:
        fail(f"Cargo.toml has no {section} version")
    return "".join(out)


def bump_package_json(relative: str, version: str) -> None:
    path = ROOT / relative
    text = path.read_text(encoding="utf-8")
    new, count = re.subn(
        r'("version"\s*:\s*")[^"]+"',
        rf'\g<1>{version}"',
        text,
        count=1,
    )
    if count != 1:
        fail(f"{relative} has no version")
    path.write_text(new, encoding="utf-8")


def bump_path_deps(relative: str, version: str) -> None:
    path = ROOT / relative
    text = path.read_text(encoding="utf-8")
    new, count = re.subn(
        r'(version = ")[^"]+(".*\bpath = ")',
        rf'\g<1>{version}\g<2>',
        text,
    )
    if count != 1:
        fail(f"{relative} has {count} path dependencies, expected 1")
    path.write_text(new, encoding="utf-8")


def bump_lock(version: str) -> None:
    path = ROOT / "Cargo.lock"
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    pending = False
    updated = 0
    out: list[str] = []
    for line in lines:
        if line.startswith("[[package]]"):
            pending = False
        elif line.startswith("name = "):
            name = line.split('"')[1]
            pending = name in LOCK_PACKAGES
        elif pending and line.startswith("version = "):
            newline = "\n" if line.endswith("\n") else ""
            line = f'version = "{version}"{newline}'
            pending = False
            updated += 1
        out.append(line)
    if updated != len(LOCK_PACKAGES):
        fail(f"Cargo.lock updated {updated} packages, expected {len(LOCK_PACKAGES)}")
    path.write_text("".join(out), encoding="utf-8")


def bump_versions(version: str) -> None:
    cargo = ROOT / "Cargo.toml"
    cargo.write_text(
        replace_version_line(cargo.read_text(encoding="utf-8"), version, section="[workspace.package]"),
        encoding="utf-8",
    )
    for relative in PACKAGE_JSONS:
        bump_package_json(relative, version)
    for relative in PATH_DEP_FILES:
        bump_path_deps(relative, version)
    bump_lock(version)
    run(
        ["cargo", "metadata", "--offline", "--locked", "--format-version", "1", "--no-deps"],
        capture=True,
    )


def require_clean_tree() -> None:
    result = run(["git", "status", "--porcelain"], capture=True)
    if result.stdout.strip():
        fail("worktree is not clean. Commit or stash before cutting a release")


def commit_release(tag: str) -> None:
    files = [
        "CHANGELOG.md",
        "Cargo.toml",
        "Cargo.lock",
        *PACKAGE_JSONS,
        *PATH_DEP_FILES,
    ]
    run(["git", "add", "--", *files])
    run(["git", "commit", "-m", f"chore(release): {tag}"])


def print_publish_commands(tag: str) -> None:
    print("This does not tag or push. When the commit looks right:")
    print()
    print("git push origin HEAD")
    print(f"git tag {tag}")
    print(f"git push origin {tag}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Cut a release locally. Does not tag or push.")
    parser.add_argument("version", help="version to release, with or without a leading v")
    parser.add_argument("--dry-run", action="store_true", help="print the changelog and bumps, then stop")
    args = parser.parse_args()
    version = args.version[1:] if args.version.startswith("v") else args.version
    if VERSION_RE.fullmatch(version) is None:
        fail(f"version is not semver: {version}")
    tag = f"v{version}"
    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    if f"## [{version}]" in changelog:
        fail(f"CHANGELOG.md already has a {version} section")

    require_git_cliff()
    previous = previous_release_tag()
    section = changelog_section(tag)
    if "\n- " not in f"\n{section}":
        fail(f"no unreleased commits since {previous}")

    if args.dry_run:
        print(f"dry run for {tag} (previous tag {previous})")
        print()
        print(section.rstrip())
        print()
        print("version bumps:")
        print(f"  Cargo.toml [workspace.package] version -> {version}")
        for relative in PACKAGE_JSONS:
            print(f"  {relative} -> {version}")
        for relative in PATH_DEP_FILES:
            print(f"  {relative} path dependency -> {version}")
        print("  Cargo.lock workspace packages -> " + ", ".join(LOCK_PACKAGES))
        print()
        print(f"commit: chore(release): {tag}")
        print()
        print_publish_commands(tag)
        return

    require_clean_tree()
    prepend_changelog(tag)
    bump_versions(version)
    commit_release(tag)
    print(f"committed chore(release): {tag}")
    print()
    print_publish_commands(tag)


if __name__ == "__main__":
    main()
