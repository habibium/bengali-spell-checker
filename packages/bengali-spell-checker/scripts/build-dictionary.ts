// Usage: tsx scripts/build-dictionary.ts [--out <dir>]... [--verbose]
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { buildDictionary } from "./dictionary.ts";

const packageDir = resolve(import.meta.dirname, "..");
const sourceDir = resolve(packageDir, "../../dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01");
const LICENSE_FILES = ["COPYING", "Copyright", "README-bn_BD.txt"];

const { values } = parseArgs({
  options: {
    out: { type: "string", multiple: true },
    verbose: { type: "boolean", default: false },
  },
});
const outDirs = (values.out?.length ? values.out : [join(packageDir, "dictionary")]).map((d) => resolve(d));

const [aff, dic, extraWords] = await Promise.all([
  readFile(join(sourceDir, "bn_BD.aff"), "utf8"),
  readFile(join(sourceDir, "bn_BD.dic"), "utf8"),
  readFile(join(packageDir, "data/extra-words.txt"), "utf8"),
]);
const result = buildDictionary(aff, dic, extraWords);

for (const dir of outDirs) {
  await mkdir(dir, { recursive: true });
  await Promise.all([
    writeFile(join(dir, "bn_BD.aff"), result.aff),
    writeFile(join(dir, "bn_BD.dic"), result.dic),
    ...LICENSE_FILES.map((f) => copyFile(join(sourceDir, f), join(dir, f))),
  ]);
}

const s = result.stats;
console.log(
  [
    `dictionary: ${s.entriesIn} entries -> ${s.entriesOut}` +
      ` (${s.duplicatesMerged} duplicates merged, ${s.rejected.length} rejected, ${s.unknownFlagsDropped} unknown flags dropped)`,
    `affixes: ${s.affixRulesIn} rules -> ${s.affixRulesOut}; merged groups: ${s.affixGroupsMerged.join(", ") || "none"};` +
      ` PFX flags renamed: ${JSON.stringify(s.flagAliases)}`,
    `REP: ${s.repIn} -> ${s.repOut}`,
    `written to: ${outDirs.join(", ")}`,
  ].join("\n"),
);
if (values.verbose) console.log("rejected entries:\n" + s.rejected.map((l) => `  ${JSON.stringify(l)}`).join("\n"));
