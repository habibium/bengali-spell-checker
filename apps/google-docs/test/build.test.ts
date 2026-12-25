import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";

const dist = new URL("../dist/", import.meta.url);
const file = (name: string) => readFileSync(new URL(name, dist), "utf8");

test("the manifest asks only for the open document and the sidebar", () => {
  assert.deepEqual((JSON.parse(file("appsscript.json")) as { oauthScopes: string[] }).oauthScopes, [
    "https://www.googleapis.com/auth/documents.currentonly",
    "https://www.googleapis.com/auth/script.container.ui",
  ]);
});

test("the server uses no service that can send data out", () => {
  assert.doesNotMatch(file("Code.js"), /UrlFetchApp|MailApp|GmailApp|DriveApp|XMLHttpRequest|fetch\(/);
});

test("the page's scripts have nothing HtmlService could mistake for a comment", () => {
  const scripts = [...file("Sidebar.html").matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(([, code]) => code);
  assert.equal(scripts.length, 2);
  for (const code of scripts) assert.ok(!code.includes("//") && code.length > 1000);
});

test("the project stays far below the reported 10 MB limit", () => {
  const total = readdirSync(dist).reduce((sum, name) => sum + statSync(new URL(name, dist)).size, 0);
  assert.ok(total < 3_000_000, `${total} bytes`);
});
