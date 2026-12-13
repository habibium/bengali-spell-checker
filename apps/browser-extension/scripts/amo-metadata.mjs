import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Prints the --amo-metadata JSON for `web-ext sign`. With --update, only the version fields:
// AMO re-applies listing fields on every upload and may send them to content review again.
// AMO production has no Bengali locale, so the listing is en-US with the Bengali text inside it.

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(appRoot, path), "utf8");
const messages = (lang) => JSON.parse(read(`public/_locales/${lang}/messages.json`));
const description = (lang) => {
  const match = read(`store/listing.${lang}.md`).match(/```text\n([\s\S]*?)```/);
  if (!match) throw new Error(`store/listing.${lang}.md has no description block`);
  return match[1].trim();
};

export function amoMetadata({ update = false } = {}) {
  const version = {
    license: "GPL-3.0-only",
    approval_notes:
      "The source archive is attached. SOURCE-BUILD.md at its root lists the exact tool versions; the build is `bash apps/browser-extension/scripts/release-build.sh`. The WASM file is the project's own Rust spell checker (crates/bengali-spell-checker-wasm). The extension makes no network requests.",
  };
  if (update) return { version };
  const name = `${messages("en").name.message} (${messages("bn").name.message})`;
  const summary = messages("en").description.message;
  const full = `${description("en")}\n\n${description("bn")}`;
  if ([...name].length > 50) throw new Error(`AMO name is over 50 characters: ${name}`);
  if ([...summary].length > 250) throw new Error("AMO summary is over 250 characters");
  if ([...full].length > 15000) throw new Error("AMO description is over 15000 characters");
  return {
    default_locale: "en-US",
    name: { "en-US": name },
    summary: { "en-US": summary },
    description: { "en-US": full },
    categories: ["language-support"],
    homepage: { "en-US": "https://bnspell.habibium.com/en/browser-extension/" },
    version,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.stdout.write(`${JSON.stringify(amoMetadata({ update: process.argv.includes("--update") }), null, 2)}\n`);
}
