# Releasing

0.1.0 is the first public beta. Its changelog section is written by hand. Later versions are generated with git-cliff. The npm package 0.1.0 was published by hand on 2026-12-06, so the workflow's npm step skips for v0.1.0 (no `NPM_TOKEN`). The workflow runs when a `v*` tag is pushed, and each registry step skips with a message when its secret is missing.

The tag's commit must contain `.github/workflows/release.yml`. The workflow checks that the tag matches the workspace crate version, the `bengali-spell-checker` path dependency in the other crates, `packages/bengali-spell-checker`, and `apps/vscode`.

## 0.1.0

The version numbers are already `0.1.0`. Do not run the release script for this version. Push the commit, then the tag.

```sh
git tag v0.1.0
git push origin HEAD
git push origin v0.1.0
```

The GitHub release body is the `[0.1.0]` section of `CHANGELOG.md`, followed by `scripts/release-install.md`.

## Later versions

Install git-cliff 2.14.2 or newer. `cliff.toml` is written for that release. From the repository root:

```sh
pnpm release:notes 0.2.0
```

That prepends `## [0.2.0]` to `CHANGELOG.md` from the commits since the previous `v*` tag, bumps the versions, updates `Cargo.lock`, and commits `chore(release): v0.2.0`. It does not tag or push. `pnpm release:notes 0.2.0 --dry-run` prints the changelog section and the version bumps and leaves the tree alone.

`apps/vscode/CHANGELOG.md` is the extension's own changelog. Edit it by hand when the Marketplace notes should change.

When the commit looks right, the script prints:

```sh
git push origin HEAD
git tag v0.2.0
git push origin v0.2.0
```

For that tag, and every tag after 0.1.0, the GitHub release body is the git-cliff entry with the changelog header removed, then the same install block. A tag whose name contains `-` is marked as a prerelease.

## Accounts and tokens

Create these yourself. No account, token, or publisher was created with the release prep.

### npm

The package name `bengali-spell-checker` was free when this file was written.

1. Create an account at [npmjs.com](https://www.npmjs.com/signup) and turn on two-factor authentication.
2. Generate a granular access token that can publish a new package (the package does not exist yet, so a token limited to packages you already own cannot create it). Give it read and write, and bypass two-factor authentication so GitHub Actions can publish without a one-time code.
3. Add the token as the Actions secret `NPM_TOKEN`.

Trusted publishing can replace the token after the first successful publish. It cannot create the package, because the publisher is configured on the package's settings page.

1. On npm, open the package settings and add a trusted publisher for GitHub Actions.
   - Organization or user: `habibium`
   - Repository: `bengali-spell-checker`
   - Workflow filename: `release.yml` (the file name only, not a path)
   - Allow direct `npm publish`. Publishers created after 3 September 2026 default to staged publish only, and this workflow runs `npm publish`.
2. Add the Actions variable `NPM_TRUSTED_PUBLISHING` with the value `true`.
3. Delete `NPM_TOKEN` when you want the workflow to use the publisher. While `NPM_TOKEN` is set, the workflow uses the token.

Trusted publishing needs npm 11.5.1 or newer and Node.js 22.14 or newer. The workflow uses Node.js 24 and checks the npm version before it publishes. It requests `id-token: write` and passes `--provenance`.

### crates.io

These names were free when this file was written: `bengali-spell-checker`, `bnspell-cli`, `bnspell-api`. `bengali-spell-checker-wasm` is not published (`publish = false`).

1. Sign in at [crates.io](https://crates.io) with the GitHub account that should own the crates, and verify the email address.
2. Create an API token that is allowed to publish new crates.
3. Add it as the Actions secret `CARGO_REGISTRY_TOKEN`.

The workflow publishes `bengali-spell-checker`, then `bnspell-cli`, then `bnspell-api`, and waits between them so the index can catch up.

`cargo install bnspell-cli` and `cargo install bnspell-api` do not include the word list. Users pass `--dict` or `BNSPELL_DICT`. The directory comes from `pnpm --filter bengali-spell-checker build:dictionary` or from the npm package's `dictionary/` folder. The Docker image and the npm package are the distributions that contain the dictionary.

### Visual Studio Marketplace

`apps/vscode/package.json` sets `"publisher": "habibium"`. Create that publisher id before the first publish. A different id will be rejected, and changing the id later is a different extension.

1. Sign in at [Visual Studio Marketplace](https://marketplace.visualstudio.com/manage) with a Microsoft account.
2. Create a publisher whose id is exactly `habibium`. The form creates an Azure DevOps organization if you do not already have one.
3. On the publisher page, open Trusted Publishing and add a policy for the GitHub repository `habibium/bengali-spell-checker` and the workflow file `release.yml`. The workflow then publishes with `vsce publish --oidc` and needs no token.
4. Only if trusted publishing is not available: create an Azure DevOps personal access token (organization: all accessible organizations; scopes: Custom defined, then Marketplace → Manage) and add it as the Actions secret `VSCE_PAT`, which takes precedence.

### Open VSX

1. Create an Eclipse account at [accounts.eclipse.org](https://accounts.eclipse.org).
2. Sign in at [open-vsx.org](https://open-vsx.org) and accept the publisher agreement.
3. Create the namespace `habibium` (the + next to Namespaces in the user settings). It has to match the extension's `publisher` field.
4. Under Trusted Publishers, register GitHub Actions for the repository `habibium/bengali-spell-checker` and the workflow `release.yml`, with no environment. The workflow then publishes with `ovsx publish --trusted-publishing` and needs no token.
5. Only if trusted publishing is not available: create an access token in the Open VSX user settings and add it as the Actions secret `OVSX_PAT`, which takes precedence.

### GitHub

Repository → Settings → Secrets and variables → Actions.

Secrets:

| Name | Used for |
| --- | --- |
| `NPM_TOKEN` | npm, until trusted publishing is configured |
| `CARGO_REGISTRY_TOKEN` | crates.io |
| `VSCE_PAT` | Visual Studio Marketplace, only without trusted publishing |
| `OVSX_PAT` | Open VSX, only without trusted publishing |

Variable, only after the npm trusted publisher exists and allows direct publish:

| Name | Value |
| --- | --- |
| `NPM_TRUSTED_PUBLISHING` | `true` |

The container image does not need a personal token. The workflow logs in to `ghcr.io` with `GITHUB_TOKEN` and pushes `ghcr.io/habibium/bnspell-api`. New GitHub Container Registry packages are private. After the first push, open the package and set its visibility to public if Dokploy or anyone else should pull it without a token. For tag `v0.1.0` the tags are `0.1.0`, `0.1`, and `latest`. The image is `linux/amd64`.

A missing secret does not fail the workflow. The step prints that it is skipping. Add the secret and re-run that job. Do not re-run a job that already published: npm and crates.io reject a second upload of the same version. Re-running the image job overwrites the same tags. Re-running the GitHub Release job updates the assets.

## What the tag does

`.github/workflows/release.yml`:

- Publishes the npm package with provenance when `NPM_TOKEN` is set, or when `NPM_TRUSTED_PUBLISHING` is `true`.
- Publishes the three crates when `CARGO_REGISTRY_TOKEN` is set.
- Builds the VS Code extension, publishes it to the Marketplace through trusted publishing (or `VSCE_PAT` when set), and to Open VSX through trusted publishing (or `OVSX_PAT` when set).
- Builds `bnspell` for Linux (x86_64 and aarch64), macOS (x86_64 and aarch64), and Windows (x86_64), and attaches those archives, the `.vsix`, and `SHA256SUMS` to a GitHub Release. The release notes are the hand-written 0.1.0 section, or the git-cliff entry for any later tag, followed by `scripts/release-install.md`.
- Builds and pushes the API image to GHCR.

Deploying the API on a Dokploy VPS is separate from the tag. The Dockerfile path, port, and environment variables are in [crates/bnspell-api/README.md](crates/bnspell-api/README.md). Set `BNSPELL_TRUSTED_PROXY=true` there, and set `BNSPELL_CORS_ORIGINS` to the site that will call the API.
