import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { amoToken, listingUpdate } from "../scripts/amo-listing.mjs";
import { amoMetadata } from "../scripts/amo-metadata.mjs";

const root = new URL("../", import.meta.url);
const messages = (lang: string) =>
  JSON.parse(readFileSync(new URL(`public/_locales/${lang}/messages.json`, root), "utf8")) as Record<string, { message: string }>;
const description = (lang: string) => readFileSync(new URL(`store/listing.${lang}.md`, root), "utf8").match(/```text\n([\s\S]*?)```/)?.[1] ?? "";

test("listing text fits every store's limits", () => {
  for (const lang of ["bn", "en"]) {
    // Chrome takes the summary from the manifest description and the name from the manifest name.
    assert.ok([...messages(lang).description!.message].length <= 132, `${lang} summary over 132`);
    assert.ok([...messages(lang).name!.message].length <= 75, `${lang} name over 75`);
    // Edge warns about longer short names.
    assert.ok([...messages(lang).shortName!.message].length <= 12, `${lang} short name over 12`);
    // Edge rejects descriptions shorter than 250 characters.
    const length = [...description(lang).trim()].length;
    assert.ok(length >= 250 && length <= 10_000, `${lang} description is ${length} characters`);
  }
});

test("AMO metadata has what a first listed version needs", () => {
  const full = amoMetadata();
  assert.equal(full.default_locale, "en-US");
  assert.deepEqual(full.categories, ["language-support"]);
  assert.equal(full.version.license, "GPL-3.0-only");
  assert.ok(full.summary["en-US"]);
  assert.deepEqual(Object.keys(amoMetadata({ update: true })), ["version"]);
});

test("the Firefox listing update carries the current name and nothing about versions", () => {
  assert.deepEqual(Object.keys(listingUpdate()), ["name", "summary", "description", "homepage"]);
  assert.equal(listingUpdate().name["en-US"], "Bangla Spell Checker (বাংলা স্পেল চেকার)");
});

test("the AMO token is a short-lived HS256 JWT", () => {
  const [head, claims, signature] = amoToken("user:1:2", "secret", 1000).split(".") as [string, string, string];
  assert.deepEqual(JSON.parse(Buffer.from(head, "base64url").toString()), { alg: "HS256", typ: "JWT" });
  const { iss, iat, exp } = JSON.parse(Buffer.from(claims, "base64url").toString());
  assert.deepEqual([iss, iat, exp], ["user:1:2", 1000, 1060]);
  assert.equal(signature, createHmac("sha256", "secret").update(`${head}.${claims}`).digest("base64url"));
});
