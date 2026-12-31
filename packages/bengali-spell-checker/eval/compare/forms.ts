// Usage: pnpm exec tsx eval/compare/forms.ts <bn_BD.aff> <bn_BD.dic>
// Counts the distinct word forms Hunspell accepts from a dictionary, after `normalize`.
// This is the count `export:dictionary` prints for our own dictionary: nspell expands the affix
// rules, and because it chains more affixes than Hunspell, only forms Hunspell accepts are kept.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import nspell from "nspell";
import { normalize } from "../../src/normalize.ts";

const [aff, dic] = process.argv.slice(2).map((path) => resolve(path));
if (!aff || !dic) throw new Error("Usage: forms.ts <aff> <dic>");
const { data } = nspell(readFileSync(aff, "utf8"), readFileSync(dic, "utf8")) as unknown as { data: Record<string, unknown> };
const worker = spawn(process.env.PYTHON3 ?? "python3", ["-I", join(import.meta.dirname, "spell_batch.py"), aff, dic], {
  stdio: ["pipe", "pipe", "inherit"],
});
const forms = new Set<string>();
const read = (async () => {
  for await (const line of createInterface({ input: worker.stdout })) forms.add(normalize(line));
})();
const candidates = Object.keys(data);
for (let i = 0; i < candidates.length; i += 5000) {
  if (!worker.stdin.write(`${candidates.slice(i, i + 5000).join("\n")}\n`)) await once(worker.stdin, "drain");
}
worker.stdin.end();
await read;
console.log(`${forms.size} accepted forms from ${candidates.length} expanded candidates`);
