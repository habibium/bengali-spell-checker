// Usage: pnpm exec tsx packages/bengali-spell-checker/eval/compare/run.ts [--only=id,id] [--lists]
// --lists rescores only the word lists and keeps the other numbers of the previous run.
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSpellChecker, normalize, tokenize, type SpellChecker } from "../../src/node.ts";

const SUGGEST_LIMIT = 10;
const here = dirname(fileURLToPath(import.meta.url));
const packageDir = resolve(here, "../..");
const repoRoot = resolve(packageDir, "../..");
const cacheDir = join(here, "cache");
const jacobDir = resolve(repoRoot, "dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01");

const ENGINE_IDS = [
  "bnspell",
  "bnspell-strict",
  "hunspell-jacob",
  "hunspell-libreoffice",
  "hunspell-ankur",
  "aspell",
  "bnlp",
  "bhashabid",
  "cspell",
] as const;

type EngineId = (typeof ENGINE_IDS)[number];

interface FilePin {
  url: string;
  sha256: string;
  filename: string;
}

interface PairScore {
  pairs: number;
  correctAccepted: number;
  caught: number;
  top1: number;
  top5: number;
  suggestSamples: number;
  suggestMedianMs: number;
  suggestP95Ms: number;
}

interface ListScore {
  words: number;
  accepted: number;
}

interface Column {
  id: string;
  label: string;
  detail: string;
  complex: PairScore;
  wiki: PairScore;
  wikiHeldOut?: PairScore;
  formalWords: number;
  formalFp: number;
  informalWords: number;
  informalFp: number;
  properNouns?: ListScore;
  loanwords?: ListScore;
}

interface Adapter {
  id: EngineId;
  label: string;
  detail: string;
  correct(word: string): Promise<boolean>;
  suggest(word: string): Promise<{ words: string[]; ms: number }>;
  close(): Promise<void>;
}

interface Inputs {
  complex: [string, string][];
  wiki: [string, string][];
  wikiHeldOut: [string, string][];
  formal: string[];
  informal: string[];
  properNouns: string[];
  loanwords: string[];
  collapsedComplex: number;
  collapsedWiki: number;
}

interface Ready {
  ready?: boolean;
  detail?: string;
  error?: string;
}

interface Response {
  id?: number;
  correct?: boolean;
  suggestions?: string[];
  ms?: number;
  error?: string;
  closed?: boolean;
}

const pins = JSON.parse(await readFile(join(here, "pins.json"), "utf8")) as {
  userAgent: string;
  jacob: { affSha256: string; dicSha256: string; firefox: FilePin };
  libreoffice: { commit: string; files: FilePin[] };
  ankur: FilePin;
  aspell: { engine: FilePin & { version: string }; dictionary: FilePin & { version: string } };
  nltkPunkt: FilePin;
  wheels: FilePin[];
};

function want(only: Set<string>, id: EngineId): boolean {
  return only.size === 0 || only.has(id);
}

function parseOnly(argv: string[]): Set<string> {
  const only = new Set<string>();
  for (const arg of argv) {
    if (!arg.startsWith("--only=")) throw new Error(`unknown argument ${arg}`);
    for (const id of arg.slice("--only=".length).split(",").filter(Boolean)) {
      if (!ENGINE_IDS.includes(id as EngineId)) throw new Error(`unknown engine ${id}`);
      only.add(id);
    }
  }
  return only;
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function fileSha256(path: string): Promise<string> {
  return sha256(await readFile(path));
}

async function download(pin: FilePin, dirName: string): Promise<string> {
  const dir = join(cacheDir, "src", dirName);
  const dest = join(dir, pin.filename);
  try {
    if ((await fileSha256(dest)) === pin.sha256) return dest;
  } catch {
    // A missing file is downloaded below.
  }
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  console.error(`download ${pin.filename}`);
  const response = await fetch(pin.url, {
    headers: { "user-agent": pins.userAgent, accept: "*/*" },
    redirect: "follow",
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok) throw new Error(`download failed ${response.status} ${pin.url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const hash = sha256(bytes);
  if (hash !== pin.sha256) {
    await rm(dir, { recursive: true, force: true });
    throw new Error(`checksum mismatch for ${pin.filename}: ${hash}`);
  }
  await writeFile(dest, bytes);
  return dest;
}

function python3(): string {
  return process.env.PYTHON3 ?? "python3";
}

function runPython(args: string[], env: NodeJS.ProcessEnv = process.env): Promise<void> {
  return inherit(python3(), ["-I", ...args], here, env);
}

async function extract(kind: "zip" | "tar", src: string, dest: string): Promise<void> {
  await rm(dest, { recursive: true, force: true });
  await runPython([join(here, "extract.py"), kind, src, dest]);
}

function inherit(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { cwd, env, stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${cmd} ${args.join(" ")} exited ${code}`));
    });
  });
}

function capture(cmd: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      out += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      err += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise(out.trim());
      else reject(new Error(err.trim() || `${cmd} exited ${code}`));
    });
  });
}

class LineClient {
  detail = "";
  private nextId = 1;
  private buffer = "";
  private pending: string[] = [];
  private waiters: Array<(line: string) => void> = [];
  private failed: Error | undefined;

  constructor(private readonly child: ChildProcess) {
    if (!child.stdout || !child.stdin) throw new Error("worker pipes were not created");
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      this.buffer += chunk;
      let newline = this.buffer.indexOf("\n");
      while (newline >= 0) {
        const line = this.buffer.slice(0, newline);
        this.buffer = this.buffer.slice(newline + 1);
        const waiter = this.waiters.shift();
        if (waiter) waiter(line);
        else this.pending.push(line);
        newline = this.buffer.indexOf("\n");
      }
    });
    child.on("error", (error) => this.fail(error));
    child.on("close", (code) => {
      if (code !== 0 && code !== null) this.fail(new Error(`worker exited ${code}`));
    });
  }

  private fail(error: Error): void {
    this.failed = error;
    for (const waiter of this.waiters.splice(0)) waiter("");
  }

  private readLine(timeoutMs: number): Promise<string> {
    if (this.failed && this.pending.length === 0) return Promise.reject(this.failed);
    const queued = this.pending.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    return new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => reject(new Error("worker timed out")), timeoutMs);
      this.waiters.push((line) => {
        clearTimeout(timer);
        if (!line && this.failed) reject(this.failed);
        else resolvePromise(line);
      });
    });
  }

  async ready(timeoutMs: number): Promise<string> {
    const message = JSON.parse(await this.readLine(timeoutMs)) as Ready;
    if (!message.ready) throw new Error(message.error ?? "worker failed to start");
    this.detail = message.detail ?? "";
    return this.detail;
  }

  private async request(op: string, word: string): Promise<Response> {
    const id = this.nextId++;
    this.child.stdin?.write(`${JSON.stringify({ id, op, word, limit: SUGGEST_LIMIT })}\n`);
    const line = await this.readLine(120_000);
    const message = JSON.parse(line) as Response;
    if (message.error) throw new Error(message.error);
    if (message.id !== id) throw new Error(`worker response id ${message.id} did not match ${id}`);
    return message;
  }

  async correct(word: string): Promise<boolean> {
    const message = await this.request("correct", word);
    return message.correct === true;
  }

  async suggest(word: string): Promise<{ words: string[]; ms: number }> {
    const message = await this.request("suggest", word);
    return { words: message.suggestions ?? [], ms: message.ms ?? 0 };
  }

  async close(): Promise<void> {
    if (this.child.exitCode !== null) return;
    this.child.stdin?.end();
    await new Promise<void>((resolvePromise) => this.child.on("close", () => resolvePromise()));
  }
}

function isolatedEnv(home: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    ...process.env,
    HOME: home,
    XDG_CONFIG_HOME: home,
    XDG_DATA_HOME: home,
    LC_ALL: "C.UTF-8",
    ...extra,
  };
}

async function startWorker(cmd: string, args: string[], env: NodeJS.ProcessEnv): Promise<LineClient> {
  const child = spawn(cmd, args, { env, stdio: ["pipe", "pipe", "inherit"] });
  const client = new LineClient(child);
  await client.ready(180_000);
  return client;
}

async function readLines(path: string): Promise<string[]> {
  return (await readFile(path, "utf8")).split("\n");
}

function uniquePairs(pairs: [string, string][]): { pairs: [string, string][]; collapsed: number } {
  const unique = new Map(pairs.map((pair) => [pair.join("\t"), pair]));
  const normalized = [...unique.values()].map(([wrong, right]) => [normalize(wrong), normalize(right)] as [string, string]);
  const collapsed = normalized.filter(([wrong, right]) => wrong === right).length;
  return { pairs: normalized, collapsed };
}

// The same split as eval/run.ts: dictionary fixes are chosen from the other half.
const isHeldOut = ([wrong, right]: [string, string]) => (createHash("sha256").update(`${wrong}\t${right}`).digest()[0] ?? 0) % 2 === 1;

async function loadInputs(): Promise<Inputs> {
  const complex: [string, string][] = [];
  for (const line of await readLines(join(packageDir, "complex-words.txt"))) {
    if (!line.includes(" - ")) continue;
    const [wrong, right] = line.split(" - ", 2).map((part) => part.trim());
    if (wrong && right && !wrong.includes(" ") && !right.includes(" ")) complex.push([wrong, right]);
  }
  const wiki: [string, string][] = [];
  for (const line of await readLines(join(packageDir, "eval/data/wiki-typos.tsv"))) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const [wrong, right] = trimmed.split("\t");
    const misspelling = wrong?.trim() ?? "";
    const correction = right?.trim() ?? "";
    if (!misspelling || !correction || misspelling.includes(" ") || correction.includes(" ")) continue;
    wiki.push([misspelling, correction]);
  }
  const prose = async (path: string) => {
    const lines = (await readLines(path)).filter((line) => line.trim() && !line.startsWith("#"));
    return tokenize(lines.join("\n")).map((token) => normalize(token.word));
  };
  const wordList = async (name: string) =>
    (await readLines(join(packageDir, "eval/data", name))).filter((line) => line && !line.startsWith("#")).map(normalize);
  const complexPairs = uniquePairs(complex);
  const wikiPairs = uniquePairs(wiki);
  const formal = await prose(join(packageDir, "eval/data/correct-text.txt"));
  const informal = await prose(join(packageDir, "eval/data/informal-text.txt"));
  if (complexPairs.pairs.length === 0 || wikiPairs.pairs.length === 0 || formal.length === 0 || informal.length === 0) {
    throw new Error("eval inputs produced no pairs or no tokens");
  }
  return {
    complex: complexPairs.pairs,
    wiki: wikiPairs.pairs,
    wikiHeldOut: uniquePairs(wiki.filter(isHeldOut)).pairs,
    formal,
    informal,
    properNouns: await wordList("wiktionary-proper-nouns.txt"),
    loanwords: await wordList("wiktionary-english-loanwords.txt"),
    collapsedComplex: complexPairs.collapsed,
    collapsedWiki: wikiPairs.collapsed,
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
}

async function scorePairs(
  adapter: Adapter,
  pairs: [string, string][],
  label: string,
): Promise<PairScore> {
  let correctAccepted = 0;
  let caught = 0;
  let top1 = 0;
  let top5 = 0;
  const timings: number[] = [];
  for (let index = 0; index < pairs.length; index++) {
    const [wrong, right] = pairs[index] ?? ["", ""];
    if (await adapter.correct(right)) correctAccepted++;
    if (await adapter.correct(wrong)) continue;
    caught++;
    const suggested = await adapter.suggest(wrong);
    timings.push(suggested.ms);
    const suggestions = suggested.words.map(normalize);
    if (suggestions[0] === right) top1++;
    if (suggestions.slice(0, 5).includes(right)) top5++;
    if (caught % 50 === 0) console.error(`${label} suggestions ${caught}`);
  }
  timings.sort((a, b) => a - b);
  return {
    pairs: pairs.length,
    correctAccepted,
    caught,
    top1,
    top5,
    suggestSamples: timings.length,
    suggestMedianMs: percentile(timings, 0.5),
    suggestP95Ms: percentile(timings, 0.95),
  };
}

async function falsePositives(adapter: Adapter, words: string[]): Promise<number> {
  let flagged = 0;
  for (const word of words) if (!(await adapter.correct(word))) flagged++;
  return flagged;
}

async function scoreList(adapter: Adapter, words: string[]): Promise<ListScore> {
  return { words: words.length, accepted: words.length - (await falsePositives(adapter, words)) };
}

async function score(adapter: Adapter, inputs: Inputs, previous?: Column): Promise<Column> {
  console.error(`score ${adapter.label}`);
  await adapter.correct("বাংলা");
  const properNouns = await scoreList(adapter, inputs.properNouns);
  const loanwords = await scoreList(adapter, inputs.loanwords);
  if (previous) return { ...previous, properNouns, loanwords };
  await adapter.suggest("বাংলা");
  const formalFp = await falsePositives(adapter, inputs.formal);
  const informalFp = await falsePositives(adapter, inputs.informal);
  const complex = await scorePairs(adapter, inputs.complex, `${adapter.id} complex`);
  const wiki = await scorePairs(adapter, inputs.wiki, `${adapter.id} wiki`);
  const wikiHeldOut = await scorePairs(adapter, inputs.wikiHeldOut, `${adapter.id} wiki held-out`);
  return {
    id: adapter.id,
    label: adapter.label,
    detail: adapter.detail,
    complex,
    wiki,
    wikiHeldOut,
    formalWords: inputs.formal.length,
    formalFp,
    informalWords: inputs.informal.length,
    informalFp,
    properNouns,
    loanwords,
  };
}

function localAdapter(id: EngineId, label: string, detail: string, spell: SpellChecker): Adapter {
  return {
    id,
    label,
    detail,
    correct: (word) => Promise.resolve(spell.correct(word)),
    suggest: (word) => {
      const started = performance.now();
      const words = spell.suggest(word, SUGGEST_LIMIT);
      return Promise.resolve({ words, ms: performance.now() - started });
    },
    close: () => Promise.resolve(),
  };
}

function remoteAdapter(id: EngineId, label: string, client: LineClient): Adapter {
  return {
    id,
    label,
    detail: client.detail,
    correct: (word) => client.correct(word),
    suggest: (word) => client.suggest(word),
    close: () => client.close(),
  };
}

async function assertRepoDictionary(): Promise<void> {
  const aff = await fileSha256(join(jacobDir, "bn_BD.aff"));
  const dic = await fileSha256(join(jacobDir, "bn_BD.dic"));
  if (aff !== pins.jacob.affSha256 || dic !== pins.jacob.dicSha256) {
    throw new Error("vendored Jacob dictionary hash does not match pins.json");
  }
}

async function firefoxMatchesJacob(): Promise<boolean> {
  const xpi = await download(pins.jacob.firefox, "firefox-jacob");
  const dest = join(cacheDir, "work", "firefox-jacob");
  await extract("zip", xpi, dest);
  const aff = await fileSha256(join(dest, "dictionaries/bn-BD.aff"));
  const dic = await fileSha256(join(dest, "dictionaries/bn-BD.dic"));
  return aff === pins.jacob.affSha256 && dic === pins.jacob.dicSha256;
}

async function findLibrary(prefix: string): Promise<string> {
  for (const dir of ["lib", "lib64"]) {
    let names: string[] = [];
    try {
      names = await readdir(join(prefix, dir));
    } catch {
      continue;
    }
    if (names.includes("libaspell.so")) return join(prefix, dir, "libaspell.so");
  }
  throw new Error(`libaspell.so was not installed under ${prefix}`);
}

async function ensureAspell(): Promise<{ lib: string; dictDir: string; dataDir: string; home: string }> {
  const engine = await download(pins.aspell.engine, "aspell-engine");
  const dictionary = await download(pins.aspell.dictionary, "aspell-bn");
  const prefix = join(cacheDir, "aspell");
  const home = join(cacheDir, "aspell-home");
  const stampPath = join(prefix, "installed.sha");
  const expect = `${pins.aspell.engine.sha256}\n${pins.aspell.dictionary.sha256}\n`;
  let stamp = "";
  try {
    stamp = await readFile(stampPath, "utf8");
  } catch {
    stamp = "";
  }
  const libPath = join(prefix, "lib");
  const env = isolatedEnv(home, {
    PATH: `${join(prefix, "bin")}:${process.env.PATH ?? ""}`,
    LD_LIBRARY_PATH: `${libPath}:${process.env.LD_LIBRARY_PATH ?? ""}`,
  });
  if (stamp !== expect) {
    const engineDest = join(cacheDir, "work", "aspell-engine");
    const dictDest = join(cacheDir, "work", "aspell-bn");
    await extract("tar", engine, engineDest);
    await extract("tar", dictionary, dictDest);
    const engineSrc = await soleDirectory(engineDest);
    const dictSrc = await soleDirectory(dictDest);
    const jobs = String(availableParallelism());
    console.error("build aspell");
    await inherit("./configure", [`--prefix=${prefix}`], engineSrc, env);
    await inherit("make", ["-j", jobs], engineSrc, env);
    await inherit("make", ["install"], engineSrc, env);
    await inherit("./configure", ["--vars", `ASPELL=${join(prefix, "bin/aspell")}`, `PREZIP=${join(prefix, "bin/prezip-bin")}`], dictSrc, env);
    await inherit("make", ["-j", jobs], dictSrc, env);
    await inherit("make", ["install"], dictSrc, env);
    await mkdir(prefix, { recursive: true });
    await writeFile(stampPath, expect);
  }
  await mkdir(home, { recursive: true });
  const [dictDir, dataDir, lib] = await Promise.all([
    capture(join(prefix, "bin/aspell"), ["config", "dict-dir"], env),
    capture(join(prefix, "bin/aspell"), ["config", "data-dir"], env),
    findLibrary(prefix),
  ]);
  return { lib, dictDir, dataDir, home };
}

async function soleDirectory(parent: string): Promise<string> {
  const names = (await readdir(parent, { withFileTypes: true })).filter((entry) => entry.isDirectory());
  const name = names[0]?.name;
  if (names.length !== 1 || !name) throw new Error(`expected one directory in ${parent}`);
  return join(parent, name);
}

async function python312(): Promise<string> {
  const candidate = process.env.PYTHON ?? "python3.12";
  const version = await capture(candidate, ["-c", "import sys; print('%d.%d' % sys.version_info[:2])"], process.env).catch(() => "");
  if (version !== "3.12") {
    throw new Error(`BNLP and bhashabid wheels are pinned for CPython 3.12. Set PYTHON to that interpreter (got ${candidate} ${version || "missing"}).`);
  }
  return candidate;
}

async function ensurePunkt(): Promise<string> {
  const zip = await download(pins.nltkPunkt, "nltk-punkt");
  const root = join(cacheDir, "nltk_data");
  const marker = join(root, "tokenizers/punkt/PY3/README");
  try {
    await readFile(marker);
    return root;
  } catch {
    // The zip's top directory is punkt/, which belongs under tokenizers/.
  }
  const dest = join(cacheDir, "work", "nltk-punkt");
  await extract("zip", zip, dest);
  await rm(join(root, "tokenizers"), { recursive: true, force: true });
  await mkdir(join(root, "tokenizers"), { recursive: true });
  await rename(join(dest, "punkt"), join(root, "tokenizers/punkt"));
  return root;
}

async function ensureVenv(): Promise<string> {
  const interpreter = await python312();
  const venv = join(cacheDir, "py312");
  const stampPath = join(venv, "wheels.sha");
  const expect = pins.wheels.map((wheel) => wheel.sha256).join("\n");
  let stamp = "";
  try {
    stamp = await readFile(stampPath, "utf8");
  } catch {
    stamp = "";
  }
  const python = join(venv, "bin/python");
  if (stamp === expect) return python;
  const wheelhouse = join(cacheDir, "wheelhouse");
  await rm(wheelhouse, { recursive: true, force: true });
  await mkdir(wheelhouse, { recursive: true });
  for (const wheel of pins.wheels) {
    const file = await download(wheel, `wheel-${wheel.filename}`);
    await copyFile(file, join(wheelhouse, wheel.filename));
  }
  await rm(venv, { recursive: true, force: true });
  await inherit(interpreter, ["-m", "venv", venv], here, process.env);
  await inherit(join(venv, "bin/pip"), ["install", "--no-index", "--find-links", wheelhouse, "bnlp_toolkit==4.4.1", "bhashabid==1.0.1"], here, process.env);
  await writeFile(stampPath, expect);
  return python;
}

async function ensureCspell(): Promise<string> {
  const install = join(cacheDir, "cspell-install");
  const lock = await fileSha256(join(here, "cspell/package-lock.json"));
  const stampPath = join(install, "lock.sha");
  let stamp = "";
  try {
    stamp = await readFile(stampPath, "utf8");
  } catch {
    stamp = "";
  }
  if (stamp !== lock) {
    await rm(install, { recursive: true, force: true });
    await mkdir(install, { recursive: true });
    await copyFile(join(here, "cspell/package.json"), join(install, "package.json"));
    await copyFile(join(here, "cspell/package-lock.json"), join(install, "package-lock.json"));
    const home = join(cacheDir, "npm-home");
    await mkdir(home, { recursive: true });
    await inherit(
      "npm",
      ["ci", "--ignore-scripts", "--no-audit", "--no-fund", `--cache=${join(cacheDir, "npm-cache")}`],
      install,
      isolatedEnv(home),
    );
    await writeFile(stampPath, lock);
  }
  const worker = join(install, "cspell-worker.mjs");
  await copyFile(join(here, "cspell-worker.mjs"), worker);
  return worker;
}

async function hunspellAdapter(id: EngineId, label: string, aff: string, dic: string, note: string): Promise<Adapter> {
  const home = join(cacheDir, "worker-home");
  await mkdir(home, { recursive: true });
  const client = await startWorker(python3(), ["-I", "-u", join(here, "worker.py"), "hunspell", aff, dic], isolatedEnv(home));
  const adapter = remoteAdapter(id, label, client);
  adapter.detail = `${adapter.detail}; ${note}`;
  return adapter;
}

const pct = (count: number, total: number) => (total === 0 ? "n/a" : `${((count / total) * 100).toFixed(1)}%`);
const listPct = (score?: ListScore) => (score ? pct(score.accepted, score.words) : "n/a");
const ms = (score: PairScore) => (score.suggestSamples === 0 ? "n/a" : `${score.suggestMedianMs.toFixed(0)} / ${score.suggestP95Ms.toFixed(0)} ms`);

function table(title: string, columns: Column[], rows: [string, (column: Column) => string][]): string {
  const header = `| Metric | ${columns.map((column) => column.label).join(" | ")} |`;
  const rule = `|---|${columns.map(() => "---").join("|")}|`;
  const body = rows.map(([label, cell]) => `| ${label} | ${columns.map((column) => cell(column)).join(" | ")} |`);
  return [`${title}`, "", header, rule, ...body].join("\n");
}

function render(columns: Column[], inputs: Inputs, notes: string[]): string {
  const complexRows: [string, (column: Column) => string][] = [
    [`Correct spelling accepted (${inputs.complex.length} pairs)`, (column) => pct(column.complex.correctAccepted, column.complex.pairs)],
    ["Misspelling caught", (column) => pct(column.complex.caught, column.complex.pairs)],
    ["Right fix is the first suggestion", (column) => pct(column.complex.top1, column.complex.pairs)],
    ["Right fix in the top 5", (column) => pct(column.complex.top5, column.complex.pairs)],
    ["Right fix is the first suggestion, among caught", (column) => pct(column.complex.top1, column.complex.caught)],
    ["Right fix in the top 5, among caught", (column) => pct(column.complex.top5, column.complex.caught)],
    [`False positives on formal text (${inputs.formal.length} words)`, (column) => `${pct(column.formalFp, column.formalWords)} (${column.formalFp})`],
    [`False positives on informal text (${inputs.informal.length} words)`, (column) => `${pct(column.informalFp, column.informalWords)} (${column.informalFp})`],
    ["Suggest samples", (column) => String(column.complex.suggestSamples)],
    ["Suggest, median / p95", (column) => ms(column.complex)],
  ];
  const heldOut = (key: "caught" | "top1" | "top5"): ((column: Column) => string) => (column) =>
    column.wikiHeldOut ? pct(column.wikiHeldOut[key], column.wikiHeldOut.pairs) : "n/a";
  const heldOutRows: [string, (column: Column) => string][] = [
    ["Misspelling caught", heldOut("caught")],
    ["Right fix is the first suggestion", heldOut("top1")],
    ["Right fix in the top 5", heldOut("top5")],
  ];
  const wikiRows: [string, (column: Column) => string][] = [
    [`Correct spelling accepted (${inputs.wiki.length} pairs)`, (column) => pct(column.wiki.correctAccepted, column.wiki.pairs)],
    ["Misspelling caught", (column) => pct(column.wiki.caught, column.wiki.pairs)],
    ["Right fix is the first suggestion", (column) => pct(column.wiki.top1, column.wiki.pairs)],
    ["Right fix in the top 5", (column) => pct(column.wiki.top5, column.wiki.pairs)],
    ["Right fix is the first suggestion, among caught", (column) => pct(column.wiki.top1, column.wiki.caught)],
    ["Right fix in the top 5, among caught", (column) => pct(column.wiki.top5, column.wiki.caught)],
    ["Suggest samples", (column) => String(column.wiki.suggestSamples)],
    ["Suggest, median / p95", (column) => ms(column.wiki)],
  ];
  const listRows: [string, (column: Column) => string][] = [
    [`Proper nouns accepted (${inputs.properNouns.length} words)`, (column) => listPct(column.properNouns)],
    [`English loanwords accepted (${inputs.loanwords.length} words)`, (column) => listPct(column.loanwords)],
  ];
  const details = columns.map((column) => `- ${column.label}: ${column.detail}`);
  return [
    `Node ${process.version}, ${new Date().toISOString().slice(0, 10)}`,
    "",
    table(`Complex words, ${inputs.complex.length} pairs`, columns, complexRows),
    "",
    table(`Wikipedia typos, ${inputs.wiki.length} pairs`, columns, wikiRows),
    "",
    table(`Wikipedia typos, held-out half (${inputs.wikiHeldOut.length} pairs)`, columns, heldOutRows),
    "",
    table("Wiktionary word lists", columns, listRows),
    "",
    ...details,
    "",
    ...notes,
    "",
  ].join("\n");
}

async function previousResults(): Promise<{ columns: Column[]; notes: string[] }> {
  try {
    const parsed = JSON.parse(await readFile(join(cacheDir, "results.json"), "utf8")) as {
      columns?: Column[];
      notes?: string[];
    };
    return { columns: parsed.columns ?? [], notes: parsed.notes ?? [] };
  } catch {
    return { columns: [], notes: [] };
  }
}

async function main(): Promise<void> {
  const listsOnly = process.argv.includes("--lists");
  const only = parseOnly(process.argv.slice(2).filter((arg) => arg !== "--lists"));
  await mkdir(cacheDir, { recursive: true });
  const inputs = await loadInputs();
  const previous = await previousResults();
  const columns: Column[] = [];
  const notes: string[] = [];
  const combined = () => {
    const byId = new Map(previous.columns.map((column) => [column.id, column]));
    for (const column of columns) byId.set(column.id, column);
    const noteSet = new Set([...previous.notes, ...notes]);
    return {
      columns: ENGINE_IDS.flatMap((id) => {
        const column = byId.get(id);
        return column ? [column] : [];
      }),
      notes: [...noteSet],
    };
  };
  const record = async (adapter: Adapter) => {
    try {
      const old = listsOnly ? previous.columns.find((column) => column.id === adapter.id) : undefined;
      if (listsOnly && !old) throw new Error(`--lists needs a previous full run of ${adapter.id}`);
      columns.push(await score(adapter, inputs, old));
    } finally {
      await adapter.close();
      const snapshot = combined();
      const partial = render(snapshot.columns, inputs, snapshot.notes);
      await writeFile(join(cacheDir, "results.md"), partial);
      await writeFile(
        join(cacheDir, "results.json"),
        `${JSON.stringify({ generatedAt: new Date().toISOString(), columns: snapshot.columns, notes: snapshot.notes }, null, 2)}\n`,
      );
    }
  };
  if (inputs.collapsedComplex || inputs.collapsedWiki) {
    notes.push(
      `${inputs.collapsedComplex} complex-word pairs and ${inputs.collapsedWiki} Wikipedia pairs are identical after normalization.`,
    );
  }

  if (want(only, "bnspell") || want(only, "bnspell-strict")) {
    const spell = await loadSpellChecker({ strict: false });
    if (want(only, "bnspell")) {
      await record(localAdapter("bnspell", "bnspell", "built dictionary, Rust engine via WebAssembly, non-strict policy", spell));
    }
    if (want(only, "bnspell-strict")) {
      spell.setStrict(true);
      await record(localAdapter("bnspell-strict", "bnspell strict", "built dictionary, Rust engine via WebAssembly, strict policy", spell));
    }
  }

  if (want(only, "hunspell-jacob") || want(only, "hunspell-libreoffice") || want(only, "hunspell-ankur")) {
    await assertRepoDictionary();
  }
  if (want(only, "hunspell-jacob")) {
    const same = await firefoxMatchesJacob();
    notes.push(
      same
        ? "Firefox BCM Bengali add-on 1.0.1 has the same aff and dic bytes as dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01, so it is not a separate column."
        : "Firefox BCM Bengali add-on 1.0.1 no longer matches the vendored Jacob dictionary.",
    );
    await record(await hunspellAdapter(
      "hunspell-jacob",
      "Hunspell, Jacob 2022",
      join(jacobDir, "bn_BD.aff"),
      join(jacobDir, "bn_BD.dic"),
      "bn_BD 0.01 (2022-08-02), GPL-2.0-or-later",
    ));
  }
  if (want(only, "hunspell-libreoffice")) {
    const files = new Map<string, string>();
    for (const pin of pins.libreoffice.files) files.set(pin.filename, await download(pin, `libreoffice-${pin.filename}`));
    const aff = files.get("bn_BD.aff");
    const dic = files.get("bn_BD.dic");
    if (!aff || !dic) throw new Error("LibreOffice pins are missing aff or dic");
    await record(await hunspellAdapter(
      "hunspell-libreoffice",
      "Hunspell, LibreOffice",
      aff,
      dic,
      `dictionaries@${pins.libreoffice.commit}`,
    ));
  }
  if (want(only, "hunspell-ankur")) {
    const xpi = await download(pins.ankur, "ankur-xpi");
    const dest = join(cacheDir, "work", "ankur");
    await extract("zip", xpi, dest);
    await record(await hunspellAdapter(
      "hunspell-ankur",
      "Hunspell, Ankur",
      join(dest, "dictionaries/bn-BD.aff"),
      join(dest, "dictionaries/bn-BD.dic"),
      "add-on 0.9b.2resigned1, word list 0.09b (2016-04-18), GPL-2.0-or-later",
    ));
  }
  if (want(only, "aspell")) {
    const built = await ensureAspell();
    const home = join(cacheDir, "worker-home");
    await mkdir(home, { recursive: true });
    const client = await startWorker(
      python3(),
      ["-I", "-u", join(here, "worker.py"), "aspell", built.lib, built.dictDir, built.dataDir, built.home],
      isolatedEnv(home, { LD_LIBRARY_PATH: `${dirname(built.lib)}:${process.env.LD_LIBRARY_PATH ?? ""}` }),
    );
    const aspell = remoteAdapter("aspell", "Aspell bn", client);
    aspell.detail = `${aspell.detail}; GNU Aspell ${pins.aspell.engine.version}, dictionary ${pins.aspell.dictionary.version}`;
    await record(aspell);
  }
  if (want(only, "bnlp") || want(only, "bhashabid")) {
    const python = await ensureVenv();
    const home = join(cacheDir, "worker-home");
    await mkdir(home, { recursive: true });
    if (want(only, "bnlp")) {
      const nltkData = await ensurePunkt();
      const client = await startWorker(
        python,
        ["-I", "-u", join(here, "worker.py"), "bnlp"],
        isolatedEnv(home, { NLTK_DATA: nltkData }),
      );
      const adapter = remoteAdapter("bnlp", "BNLP", client);
      adapter.detail = `${adapter.detail}; NLTK punkt is installed so the package import does not download it`;
      await record(adapter);
    }
    if (want(only, "bhashabid")) {
      const client = await startWorker(python, ["-I", "-u", join(here, "worker.py"), "bhashabid"], isolatedEnv(home));
      await record(remoteAdapter("bhashabid", "bhashabid", client));
    }
  }
  if (want(only, "cspell")) {
    const worker = await ensureCspell();
    const home = join(cacheDir, "worker-home");
    await mkdir(home, { recursive: true });
    const client = await startWorker(process.execPath, [worker], isolatedEnv(home));
    await record(remoteAdapter("cspell", "cspell bn", client));
  }

  const snapshot = combined();
  const markdown = render(snapshot.columns, inputs, snapshot.notes);
  await writeFile(join(cacheDir, "results.md"), markdown);
  await writeFile(
    join(cacheDir, "results.json"),
    `${JSON.stringify({ generatedAt: new Date().toISOString(), columns: snapshot.columns, notes: snapshot.notes }, null, 2)}\n`,
  );
  console.log(markdown);
}

await main();
