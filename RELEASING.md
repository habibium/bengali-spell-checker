# Releasing

Pushing a `v*` tag runs `.github/workflows/release.yml`, which publishes that version to npm, crates.io, the Visual Studio Marketplace, Open VSX, GHCR, GitHub Releases, and the browser extension stores that are configured. The [releases page](https://github.com/habibium/bengali-spell-checker/releases) lists what has been released.

The tag's commit must contain `.github/workflows/release.yml`. The workflow checks that the tag matches the workspace crate version, the `bengali-spell-checker` path dependency in the other crates, `packages/bengali-spell-checker`, `apps/vscode`, and `apps/browser-extension`.

## Cutting a release

Install git-cliff 2.14.2 or newer. `cliff.toml` is written for that release. From the repository root:

```sh
pnpm release:notes X.Y.Z
```

That prepends `## [X.Y.Z]` to `CHANGELOG.md` from the commits since the previous `v*` tag, bumps the versions, updates `Cargo.lock`, and commits `chore(release): vX.Y.Z`. It does not tag or push. `pnpm release:notes X.Y.Z --dry-run` prints the changelog section and the version bumps and leaves the tree alone.

`apps/vscode/CHANGELOG.md` is the extension's own changelog. Edit it by hand when the Marketplace notes should change.

The script ends by printing the commands to run once the commit looks right:

```sh
git push origin HEAD
git tag vX.Y.Z
git push origin vX.Y.Z
```

The GitHub release body is the project icon, the git-cliff entry for the tag, and the install block in `scripts/release-install.md`. The workflow generates the entry again from the commits, so text added to `CHANGELOG.md` by hand does not reach the release page. Edit the release on GitHub to add it there. (`v0.1.0` is the exception: its section was written by hand.) A tag whose name contains `-` is marked as a prerelease.

## Accounts and publishers

### npm

The workflow publishes `bengali-spell-checker` through a trusted publisher:

1. On npm, open the package settings and add a trusted publisher for GitHub Actions.
   - Organization or user: `habibium`
   - Repository: `bengali-spell-checker`
   - Workflow filename: `release.yml` (the file name only, not a path)
   - Allow direct `npm publish`. Publishers created after 3 September 2026 default to staged publish only, and this workflow runs `npm publish`.
2. Add the Actions variable `NPM_TRUSTED_PUBLISHING` with the value `true`.
3. Do not set `NPM_TOKEN`. When it is set, the workflow uses the token instead of the publisher.

Trusted publishing needs npm 11.5.1 or newer and Node.js 22.14 or newer. The workflow uses Node.js 24 and checks the npm version before it publishes. It requests `id-token: write` and passes `--provenance`.

### crates.io

The workflow publishes `bengali-spell-checker`, `bnspell-cli`, and `bnspell-api` through trusted publishing. It has no token fallback. `bengali-spell-checker-wasm` is not published (`publish = false`).

For each of the three crates, as an owner of the crate:

1. On [crates.io](https://crates.io), open the crate, then Settings → Trusted Publishing.
2. Add a GitHub publisher.
   - Repository owner: `habibium`
   - Repository name: `bengali-spell-checker`
   - Workflow filename: `release.yml`
   - Environment: leave empty
3. Save.

The job runs `rust-lang/crates-io-auth-action` before each crate, because a trusted publishing token expires after 30 minutes. It publishes `bengali-spell-checker`, then `bnspell-cli`, then `bnspell-api`, and `scripts/publish-crate.sh` retries each one so the index can catch up.

`bnspell-cli` and `bnspell-api` embed the dictionary through the `embedded-dictionary` feature of `bengali-spell-checker`. That crate packages the committed copy in `crates/bengali-spell-checker/dictionary` (about 1.2 MiB compressed, under the 10 MB crates.io limit), because `cargo publish` cannot run the TypeScript build. The release's `dictionary` job rebuilds the dictionary and fails when the committed copy differs; `crates` and `cli` wait for it. `bnspell-cli` and `bnspell-api` need the feature from the same release, so they must publish after `bengali-spell-checker`.

### Visual Studio Marketplace

`apps/vscode/package.json` sets `"publisher": "habibium"`. Changing the id is a different extension.

1. Sign in at [Visual Studio Marketplace](https://marketplace.visualstudio.com/manage) and open the `habibium` publisher.
2. Open Trusted Publishing and add a policy for the GitHub repository `habibium/bengali-spell-checker` and the workflow file `release.yml`. The workflow then publishes with `vsce publish --oidc` and needs no token.
3. Only if trusted publishing is not available: create an Azure DevOps personal access token (organization: all accessible organizations; scopes: Custom defined, then Marketplace → Manage) and add it as the Actions secret `VSCE_PAT`, which takes precedence.

### Open VSX

The namespace `habibium` matches the extension's `publisher` field.

1. Sign in at [open-vsx.org](https://open-vsx.org) with the Eclipse account that owns the namespace.
2. Under Trusted Publishers, register GitHub Actions for the repository `habibium/bengali-spell-checker` and the workflow `release.yml`, with no environment. The workflow then publishes with `ovsx publish --trusted-publishing` and needs no token.
3. Only if trusted publishing is not available: create an access token in the Open VSX user settings and add it as the Actions secret `OVSX_PAT`, which takes precedence.

### GitHub

Repository → Settings → Secrets and variables → Actions.

Secrets, none needed while every trusted publisher is configured:

| Name | Used for |
| --- | --- |
| `NPM_TOKEN` | npm, only without trusted publishing |
| `VSCE_PAT` | Visual Studio Marketplace, only without trusted publishing |
| `OVSX_PAT` | Open VSX, only without trusted publishing |

Variable, only after the npm trusted publisher exists and allows direct publish:

| Name | Value |
| --- | --- |
| `NPM_TRUSTED_PUBLISHING` | `true` |

The browser extension jobs read their own secrets and variables, listed in [apps/browser-extension/PUBLISHING.md](apps/browser-extension/PUBLISHING.md#summary-of-settings). Each store job skips with a notice until its settings exist.

The container image does not need a personal token. The workflow logs in to `ghcr.io` with `GITHUB_TOKEN` and pushes `ghcr.io/habibium/bnspell-api`. The package is public, so anyone can pull it without a token. A tag `vX.Y.Z` pushes `X.Y.Z`, `X.Y`, and `latest`. A prerelease tag pushes only its full version. The image is `linux/amd64`.

The npm job skips with a message when neither `NPM_TOKEN` nor `NPM_TRUSTED_PUBLISHING` is set. The crates.io job fails when a crate has no trusted publisher. Fix the setup and re-run that job. Do not re-run a job that already published: npm and crates.io reject a second upload of the same version. Re-running the image job overwrites the same tags. Re-running the GitHub Release job updates the assets. The store jobs reject a version they already have, so re-run only the store job that failed.

## What the tag does

`.github/workflows/release.yml`:

- Publishes the npm package with provenance when `NPM_TOKEN` is set, or when `NPM_TRUSTED_PUBLISHING` is `true`.
- Publishes the three crates through crates.io trusted publishing.
- Builds the VS Code extension, publishes it to the Marketplace through trusted publishing (or `VSCE_PAT` when set), and to Open VSX through trusted publishing (or `OVSX_PAT` when set).
- Exports the dictionary with `pnpm export:dictionary`, checks it with real `hunspell`, and keeps `bn_BD-hunspell.zip`, `bn_BD.oxt` and `bn_BD-words.zip` for the release. The unsigned Firefox package stays out of the release; CI keeps it in the `dictionary-export` artifact.
- Builds `bnspell` for Linux (x86_64 and aarch64), macOS (x86_64 and aarch64), and Windows (x86_64), and attaches those archives, the `.vsix`, the three dictionary files, the two browser extension zips, and `SHA256SUMS` to a GitHub Release. The release notes are described under [Cutting a release](#cutting-a-release).
- Builds the browser extension with `apps/browser-extension/scripts/release-build.sh`, attaches `bnspell-chrome.zip` and `bnspell-firefox.zip` to the GitHub Release, and submits it to the Chrome Web Store, Firefox Add-ons (with a source archive for review) and Edge Add-ons, each only when that store is configured. Store review takes from hours to weeks, so a version can reach the stores after the release.
- Builds and pushes the API image to GHCR.

## Deploying the website and the API

Neither https://bnspell.habibium.com nor https://bnspell-api.habibium.com is deployed by the tag. `.github/workflows/deploy.yml` deploys them from `main` after CI passes on a push. To deploy by hand, run the Deploy workflow from `main` and choose `web`, `api`, or `both`. Each half skips with a notice when one of its settings is missing.

The website runs on Cloudflare Workers static assets. The workflow publishes the `website` artifact that CI built and tested, then checks that the site answers and that the film plays in parts, which Safari needs. To go back to an earlier version, run `pnpm --filter web exec wrangler rollback`.

| Name | Kind | Value |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | The account that holds habibium.com |
| `CLOUDFLARE_API_TOKEN` | Secret | Token with Workers Scripts Edit on that account, and Workers Routes Edit and Zone Read on habibium.com |

The API runs on Dokploy and is deployed only when its files changed since its last deploy. Dokploy is reachable only inside a Tailscale network, which the workflow joins.

| Name | Kind |
| --- | --- |
| `DOKPLOY_URL` | Secret |
| `DOKPLOY_API_KEY` | Secret |
| `TAILSCALE_OAUTH_CLIENT_ID` | Secret |
| `TAILSCALE_OAUTH_SECRET` | Secret |
| `DOKPLOY_API_APP_ID` | Variable |

For your own API deployment, the Dockerfile path, port, and environment variables are in [crates/bnspell-api/README.md](crates/bnspell-api/README.md). The public instance at https://bnspell-api.habibium.com uses the values in [crates/bnspell-api/.env.example](crates/bnspell-api/.env.example); a private deployment sets `BNSPELL_TRUSTED_PROXY=true` and `BNSPELL_CORS_ORIGINS` to the site that will call the API.
