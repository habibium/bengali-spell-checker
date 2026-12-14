# Publishing the browser extension

Every `v*` tag runs `.github/workflows/release.yml`. The `browser-extension` job builds both packages and attaches `bnspell-chrome.zip` and `bnspell-firefox.zip` to the GitHub Release. The jobs `chrome-web-store`, `firefox-amo` and `edge-add-ons` then submit the new version, each only when its settings below exist. Until then a store job ends with a "skipped" notice and the release still succeeds.

The version comes from `apps/browser-extension/package.json`, which `pnpm release:notes X.Y.Z` bumps with the rest of the project. Every store refuses a version it already has, so a store job that has succeeded cannot be re-run for the same tag.

The extension first reaches the stores with the first tag cut after this workflow change. v0.3.0 was tagged before it, so its release has no extension jobs. For v0.3.0 itself, the Chrome and Edge first listings below are made by hand from `apps/browser-extension/dist/zip/` (`pnpm --filter browser-extension zip`).

Listing text, categories, screenshots and the promo tile are in [store/](store/). Privacy answers are in [store/privacy-practices.md](store/privacy-practices.md). The privacy policy URL is https://bnspell.habibium.com/en/privacy/.

After a store approves the extension, put its listing URL in `BROWSER_STORES` in `apps/web/src/site/i18n.ts`. The website's install button then links to the store instead of the zip.

## Chrome Web Store

### 1. Developer account

1. Turn on 2-Step Verification on the Google account you will publish with. The store requires it.
2. Register at https://chrome.google.com/webstore/devconsole. There is a one-time registration fee: US$5 is the last amount Google published, and the dashboard shows the current amount when you pay. Bangladesh is a supported country.
3. In Account, set the publisher name, verify the contact email, and declare trader or non-trader status. Traders' name, address and phone number are shown publicly on the listing. A free, open-source extension with no sales is normally non-trader.

### 2. First version, by hand

The API cannot create an item.

1. Choose Add new item and upload `bnspell-chrome.zip`.
2. Store listing: add both languages (the package has `bn` and `en`). Paste the description from `store/listing.bn.md` and `store/listing.en.md`. Set the category to Workflow & Planning. Upload the four screenshots for each language from `store/screenshots/`. Upload the small promo tile `store/promo/small-tile-440x280-bn.png`; Chrome takes one tile for all languages. The store icon comes from the package.
3. Privacy: copy each field from `store/privacy-practices.md`.
4. Distribution: Public, all regions.
5. Submit for review.

New items, new publishers and `<all_urls>` access all get the closer review. Expect a few days, sometimes a few weeks. Contact support after three weeks.

### 3. Keyless publishing from GitHub Actions

The workflow uses Chrome Web Store API v2 with a Google service account. GitHub's OIDC token is exchanged for that account's access token through Workload Identity Federation, so no key file is stored. Google documents service account impersonation for this API. Federation from GitHub mints the token through the same IAM call, but Google does not mention it for this API specifically, and it has not been run against the store yet.

1. Create a Google Cloud project, or pick one, and run (replace `PROJECT_ID`):

   ```sh
   PROJECT_ID=your-project
   gcloud services enable chromewebstore.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project "$PROJECT_ID"
   gcloud iam service-accounts create bnspell-release --project "$PROJECT_ID"
   gcloud iam workload-identity-pools create github --location=global --project "$PROJECT_ID"
   gcloud iam workload-identity-pools providers create-oidc bengali-spell-checker \
     --location=global --workload-identity-pool=github --project "$PROJECT_ID" \
     --issuer-uri=https://token.actions.githubusercontent.com \
     --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
     --attribute-condition="assertion.repository == 'habibium/bengali-spell-checker'"
   PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
   gcloud iam service-accounts add-iam-policy-binding "bnspell-release@${PROJECT_ID}.iam.gserviceaccount.com" \
     --project "$PROJECT_ID" --role=roles/iam.workloadIdentityUser \
     --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/attribute.repository/habibium/bengali-spell-checker"
   ```

   The service account needs no IAM roles of its own. Changes can take five minutes to apply.
2. In the Chrome Web Store dashboard, open Account and add `bnspell-release@PROJECT_ID.iam.gserviceaccount.com` as the service account. A publisher can have only one.
3. Add these GitHub Actions variables (Settings → Secrets and variables → Actions → Variables). None of them is a secret.

| Variable | Value |
| --- | --- |
| `CHROME_PUBLISHER_ID` | Publisher ID, shown in the dashboard's Account section |
| `CHROME_EXTENSION_ID` | The 32-letter item ID, shown on the item's Package page |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/bengali-spell-checker` |
| `GCP_SERVICE_ACCOUNT` | `bnspell-release@PROJECT_ID.iam.gserviceaccount.com` |

The job uploads the zip, waits for processing, and submits it for review with automatic publishing. The publish uses the visibility currently set in the dashboard. If you change visibility by hand, publish once by hand before the API can publish again.

## Firefox Add-ons (AMO)

### 1. Developer account

1. Sign in at https://addons.mozilla.org/developers/ with a Mozilla account and set a display name on your profile. No fee is listed.
2. Turn on two-factor authentication. AMO requires it for submitting and for API keys.
3. Accept the developer agreement, then open https://addons.mozilla.org/developers/addon/api/key/ and generate credentials. Confirm the email AMO sends.

### 2. GitHub secrets

| Secret | Value |
| --- | --- |
| `AMO_JWT_ISSUER` | "JWT issuer", which looks like `user:12345678:123` |
| `AMO_JWT_SECRET` | "JWT secret" |

### 3. First version

No manual listing is needed. On the first tag after the secrets exist, `web-ext sign --channel listed` creates the listed add-on `bengali-spell-checker@habibium.com` with the metadata from `scripts/amo-metadata.mjs`: name, summary, description, category Language Support, license GPL-3.0-only and the homepage. Later tags send only the version fields, so editing the listing on AMO is not overwritten.

AMO has no Bengali listing locale, so the listing is in English and the description carries both languages. The add-on itself still shows Bengali text by default.

Each submission includes `bnspell-firefox-source.zip`, because the package holds bundled JavaScript and WebAssembly. It is the tagged source plus `SOURCE-BUILD.md`, which records the tool versions of the CI build and the one command reviewers run (`scripts/release-build.sh`). Reviewers build on Ubuntu 24.04 ARM64 and compare the output with the package byte for byte.

After the first submission, add by hand in the Developer Hub: the screenshots from `store/screenshots/en/` (AMO recommends 1280x800), and the support site `https://github.com/habibium/bengali-spell-checker/issues`. AMO asks for a privacy policy only when data leaves the device, so it can stay empty; adding the URL above does no harm.

### 4. Review

Automatic validation runs first. A listed version is signed and published within about 24 hours. A human review can happen at any time after that and can block a version. The job does not wait for signing: it ends once AMO has the version. Firefox for Android gets the same version, because the manifest has `gecko_android`.

## Microsoft Edge Add-ons

### 1. Developer account

1. Register for the Microsoft Edge program in Partner Center: https://partner.microsoft.com/dashboard/microsoftedge/overview. There is no fee.
2. Sign in with a personal Microsoft account (Outlook, Hotmail or Live). Work or school accounts cannot register.
3. Choose an Individual account. It only checks that the publisher name is free. A Company account needs business verification that can take weeks. The account type and country cannot be changed later.

### 2. First version, by hand

The API can only update an extension that already exists.

1. In Partner Center choose Create new extension and upload `bnspell-chrome.zip`. Edge uses the Chrome package.
2. Availability: Public, all markets.
3. Properties: category Productivity, privacy policy URL as above, website https://bnspell.habibium.com/en/browser-extension/, support https://github.com/habibium/bengali-spell-checker/issues.
4. Privacy: copy the answers from `store/privacy-practices.md`.
5. Store listings: one per language found in the package. Edge has not documented whether Bengali is offered; if `bn` is missing, fill in English only. For each language:
   - Description from the listing file. Edge requires 250 to 10,000 characters.
   - Logo: `docs/icon.png` (512x512).
   - Up to six screenshots from `store/screenshots/`.
   - Small promotional tile from `store/promo/`.
   - Search terms from the listing file.
6. Notes for certification: "Source and build steps: https://github.com/habibium/bengali-spell-checker/tree/main/apps/browser-extension". Then Publish.

Certification takes up to seven business days.

### 3. API credentials

1. In Partner Center open Microsoft Edge → Publish API and select Enable for the new experience (API v1.1).
2. Choose Create API credentials. Copy the Client ID and the API key.
3. Copy the Product ID from the extension's Overview page, under Extension identity.

| Name | Kind | Value |
| --- | --- | --- |
| `EDGE_PRODUCT_ID` | Variable | Product ID |
| `EDGE_CLIENT_ID` | Secret | Client ID |
| `EDGE_API_KEY` | Secret | API key |

The API key expires after 72 days. Microsoft emails a reminder before then. Create a new key on the same page and replace `EDGE_API_KEY`.

The job uploads the zip, waits until Edge has processed it, and submits it with certification notes that link to the tagged source. If a previous version is still in certification, Edge refuses the new one with `InProgressSubmission`. Re-run the job once the earlier review finishes.

## Summary of settings

| Name | Kind | Store |
| --- | --- | --- |
| `CHROME_PUBLISHER_ID` | Variable | Chrome |
| `CHROME_EXTENSION_ID` | Variable | Chrome |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Variable | Chrome |
| `GCP_SERVICE_ACCOUNT` | Variable | Chrome |
| `AMO_JWT_ISSUER` | Secret | Firefox |
| `AMO_JWT_SECRET` | Secret | Firefox |
| `EDGE_PRODUCT_ID` | Variable | Edge |
| `EDGE_CLIENT_ID` | Secret | Edge |
| `EDGE_API_KEY` | Secret | Edge |
