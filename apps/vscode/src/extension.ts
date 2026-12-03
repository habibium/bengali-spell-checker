import { createSpellChecker, type DictionaryData, type SpellChecker } from "bengali-spell-checker";
import * as vscode from "vscode";
import {
  DEBOUNCE_MS,
  DEFAULT_LANGUAGES,
  DEFAULT_MAX_DOCUMENT_CHARS,
  createDebouncedByKey,
  exceedsSizeLimit,
  isCheckableScheme,
  rangeFromUtf16Offsets,
  skipReason,
  wordListEdits,
  type SkipReason,
} from "./text.ts";

const SOURCE = "Bengali Spell Checker";
const SUGGESTION_LIMIT = 5;
const SELECTOR: vscode.DocumentSelector = [
  { scheme: "file" },
  { scheme: "untitled" },
  { scheme: "vscode-vfs" },
];

interface Settings {
  enabled: boolean;
  languages: string[];
  severity: string;
  maxDocumentSize: number;
  userWords: string[];
  ignoreWords: string[];
  strict: boolean;
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const channel = vscode.window.createOutputChannel(SOURCE);
  const diagnostics = vscode.languages.createDiagnosticCollection("bengali-spell-checker");
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.name = SOURCE;
  status.command = "bengaliSpellChecker.checkDocument";
  const controller = new SpellCheckController(channel, diagnostics, status);
  context.subscriptions.push(channel, diagnostics, status, { dispose: () => controller.dispose() });
  controller.register(context);
  await controller.start(context);
}

export function deactivate(): void {}

class SpellCheckController {
  private checker: SpellChecker | undefined;
  private loadError: string | undefined;
  private settings: Settings = readSettings();
  private appliedWords = new Set<string>();
  private readonly counts = new Map<string, number>();
  private readonly debounced = createDebouncedByKey(DEBOUNCE_MS, {
    set: (callback, delayMs) => setTimeout(callback, delayMs),
    clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });

  constructor(
    private readonly channel: vscode.OutputChannel,
    private readonly diagnostics: vscode.DiagnosticCollection,
    private readonly status: vscode.StatusBarItem,
  ) {}

  dispose(): void {
    this.debounced.dispose();
  }

  register(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (!this.settings.enabled || !this.checker) return;
        if (!isVisible(event.document)) return;
        this.debounced.schedule(event.document.uri.toString(), () => {
          this.checkDocument(event.document, false);
        });
      }),
      vscode.workspace.onDidOpenTextDocument((document) => {
        if (isVisible(document)) this.checkDocument(document, false);
      }),
      vscode.window.onDidChangeVisibleTextEditors(() => {
        this.refreshVisible();
      }),
      vscode.window.onDidChangeActiveTextEditor(() => {
        this.updateStatus();
      }),
      vscode.workspace.onDidCloseTextDocument((document) => {
        this.debounced.cancel(document.uri.toString());
        this.clearDocument(document);
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration("bengaliSpellChecker")) this.applySettings();
      }),
      vscode.commands.registerCommand("bengaliSpellChecker.checkDocument", () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
          void vscode.window.showInformationMessage("Open a document to check Bengali spelling.");
          return;
        }
        this.checkDocument(editor.document, true);
      }),
      vscode.commands.registerCommand("bengaliSpellChecker.toggle", () => this.toggle()),
      vscode.commands.registerCommand("bengaliSpellChecker.addWord", () => this.addSelection()),
      vscode.commands.registerCommand("bengaliSpellChecker.addUserWord", (word: unknown) => {
        if (typeof word === "string") return this.addToList("userWords", word, vscode.ConfigurationTarget.Global);
        return undefined;
      }),
      vscode.commands.registerCommand("bengaliSpellChecker.ignoreWord", (word: unknown) => {
        if (typeof word === "string") return this.addToList("ignoreWords", word, vscode.ConfigurationTarget.Workspace);
        return undefined;
      }),
      vscode.languages.registerCodeActionsProvider(
        SELECTOR,
        { provideCodeActions: (document, _range, codeContext) => this.provideCodeActions(document, codeContext) },
        { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] },
      ),
    );
  }

  async start(context: vscode.ExtensionContext): Promise<void> {
    const started = performance.now();
    try {
      this.checker = await loadChecker(context);
      this.channel.appendLine(`Loaded spell checker in ${(performance.now() - started).toFixed(1)} ms.`);
    } catch (error) {
      this.loadError = formatError(error);
      this.channel.appendLine(`Failed to load spell checker: ${this.loadError}`);
      void vscode.window.showErrorMessage("Bengali Spell Checker failed to load. See the output for details.");
      return;
    }
    this.applySettings();
  }

  private applySettings(): void {
    this.settings = readSettings();
    this.checker?.setStrict(this.settings.strict);
    this.syncWords();
    if (!this.settings.enabled || !this.checker) {
      this.debounced.dispose();
      this.diagnostics.clear();
      this.counts.clear();
      this.updateStatus();
      return;
    }
    this.refreshVisible();
  }

  private syncWords(): void {
    const checker = this.checker;
    if (!checker) return;
    const edits = wordListEdits(this.appliedWords, [...this.settings.userWords, ...this.settings.ignoreWords]);
    try {
      for (const word of edits.remove) {
        checker.remove(word);
        this.appliedWords.delete(word);
      }
      for (const word of edits.add) {
        checker.add(word);
        this.appliedWords.add(word);
      }
    } catch (error) {
      this.channel.appendLine(`Dictionary update failed: ${formatError(error)}`);
    }
  }

  private refreshVisible(): void {
    if (!this.settings.enabled || !this.checker) {
      this.updateStatus();
      return;
    }
    const seen = new Set<string>();
    for (const editor of vscode.window.visibleTextEditors) {
      const key = editor.document.uri.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      this.checkDocument(editor.document, false);
    }
    this.updateStatus();
  }

  private checkDocument(document: vscode.TextDocument, demand: boolean): void {
    const checker = this.checker;
    if (!checker) {
      if (!demand) return;
      void vscode.window.showErrorMessage(
        this.loadError
          ? "Bengali Spell Checker failed to load. See the output for details."
          : "Bengali Spell Checker is still loading.",
      );
      return;
    }
    if (!demand && !isVisible(document)) return;
    const length = documentLength(document);
    const reason = skipReason({
      enabled: this.settings.enabled,
      languageId: document.languageId,
      languages: this.settings.languages,
      length,
      maxChars: this.settings.maxDocumentSize,
      scheme: document.uri.scheme,
    });
    if (reason) {
      this.clearDocument(document);
      if (demand) void vscode.window.showInformationMessage(skipMessage(reason, document));
      return;
    }
    const text = document.getText();
    if (exceedsSizeLimit(text.length, this.settings.maxDocumentSize)) {
      this.clearDocument(document);
      if (demand) void vscode.window.showInformationMessage(skipMessage("size", document));
      return;
    }
    let misses: { word: string; start: number; end: number }[];
    try {
      misses = checker.check(text);
    } catch (error) {
      this.channel.appendLine(`Check failed for ${document.uri.toString()}: ${formatError(error)}`);
      return;
    }
    this.diagnostics.set(
      document.uri,
      misses.map((miss) => {
        const range = rangeFromUtf16Offsets(text, miss.start, miss.end);
        const diagnostic = new vscode.Diagnostic(
          new vscode.Range(range.start.line, range.start.character, range.end.line, range.end.character),
          `Misspelled: ${miss.word}`,
          toSeverity(this.settings.severity),
        );
        diagnostic.source = SOURCE;
        diagnostic.code = miss.word;
        return diagnostic;
      }),
    );
    this.counts.set(document.uri.toString(), misses.length);
    this.updateStatus();
  }

  private clearDocument(document: vscode.TextDocument): void {
    this.diagnostics.delete(document.uri);
    this.counts.delete(document.uri.toString());
    this.updateStatus();
  }

  private updateStatus(): void {
    if (!this.settings.enabled) {
      this.status.hide();
      return;
    }
    const editor = vscode.window.activeTextEditor;
    const count = editor ? this.counts.get(editor.document.uri.toString()) : undefined;
    if (!editor || count === undefined || !isCheckableScheme(editor.document.uri.scheme)) {
      this.status.hide();
      return;
    }
    this.status.text = `$(book) Bengali: ${count}`;
    this.status.tooltip = count === 1 ? "1 misspelling" : `${count} misspellings`;
    this.status.show();
  }

  private provideCodeActions(
    document: vscode.TextDocument,
    codeContext: vscode.CodeActionContext,
  ): vscode.CodeAction[] {
    const checker = this.checker;
    if (!checker) return [];
    const actions: vscode.CodeAction[] = [];
    for (const diagnostic of codeContext.diagnostics) {
      if (diagnostic.source !== SOURCE || typeof diagnostic.code !== "string" || diagnostic.code.length === 0) continue;
      const word = diagnostic.code;
      let suggestions: string[] = [];
      try {
        suggestions = checker.suggest(word, SUGGESTION_LIMIT).slice(0, SUGGESTION_LIMIT);
      } catch (error) {
        this.channel.appendLine(`Suggestions failed for ${word}: ${formatError(error)}`);
      }
      suggestions.forEach((suggestion, index) => {
        if (!suggestion) return;
        const action = new vscode.CodeAction(`Change to ${suggestion}`, vscode.CodeActionKind.QuickFix);
        action.edit = new vscode.WorkspaceEdit();
        action.edit.replace(document.uri, diagnostic.range, suggestion);
        action.diagnostics = [diagnostic];
        action.isPreferred = index === 0;
        actions.push(action);
      });
      actions.push(commandFix(diagnostic, "Add to user dictionary", "bengaliSpellChecker.addUserWord", word));
      actions.push(commandFix(diagnostic, "Ignore in this workspace", "bengaliSpellChecker.ignoreWord", word));
    }
    return actions;
  }

  private async toggle(): Promise<void> {
    const config = vscode.workspace.getConfiguration("bengaliSpellChecker");
    const enabled = typeof config.get("enabled") === "boolean" ? config.get<boolean>("enabled", true) : true;
    const inspected = config.inspect<boolean>("enabled");
    const target =
      inspected?.workspaceFolderValue !== undefined
        ? vscode.ConfigurationTarget.WorkspaceFolder
        : inspected?.workspaceValue !== undefined
          ? vscode.ConfigurationTarget.Workspace
          : vscode.ConfigurationTarget.Global;
    await config.update("enabled", !enabled, target);
  }

  private async addSelection(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    const word = editor ? selectedWord(editor.document.getText(editor.selection)) : undefined;
    if (!word) {
      void vscode.window.showInformationMessage("Select a word to add to the user dictionary.");
      return;
    }
    await this.addToList("userWords", word, vscode.ConfigurationTarget.Global);
  }

  private async addToList(
    key: "userWords" | "ignoreWords",
    word: string,
    target: vscode.ConfigurationTarget,
  ): Promise<void> {
    const trimmed = word.trim();
    if (!trimmed || /\s/u.test(trimmed)) return;
    const config = vscode.workspace.getConfiguration("bengaliSpellChecker");
    const existing = listForUpdate(config, key, target);
    if (existing.some((item) => item.trim() === trimmed)) return;
    try {
      await config.update(key, [...existing, trimmed], target);
    } catch (error) {
      this.channel.appendLine(`Could not update ${key}: ${formatError(error)}`);
      void vscode.window.showErrorMessage(
        key === "ignoreWords"
          ? "Could not update workspace ignore words. Open a folder and try again."
          : "Could not update the user dictionary.",
      );
    }
  }
}

function commandFix(diagnostic: vscode.Diagnostic, title: string, command: string, word: string): vscode.CodeAction {
  const action = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix);
  action.command = { command, title, arguments: [word] };
  action.diagnostics = [diagnostic];
  return action;
}

function selectedWord(raw: string): string | undefined {
  const word = raw.trim();
  if (!word || /\s/u.test(word)) return undefined;
  return word;
}

function isVisible(document: vscode.TextDocument): boolean {
  return vscode.window.visibleTextEditors.some((editor) => editor.document.uri.toString() === document.uri.toString());
}

function documentLength(document: vscode.TextDocument): number {
  if (document.lineCount === 0) return 0;
  return document.offsetAt(document.lineAt(document.lineCount - 1).range.end);
}

function readSettings(): Settings {
  const config = vscode.workspace.getConfiguration("bengaliSpellChecker");
  return {
    enabled: readBoolean(config, "enabled", true),
    languages: readStringArray(config, "languages", DEFAULT_LANGUAGES),
    severity: readString(config, "severity", "Information"),
    maxDocumentSize: readNumber(config, "maxDocumentSize", DEFAULT_MAX_DOCUMENT_CHARS),
    userWords: readStringArray(config, "userWords", []),
    ignoreWords: readStringArray(config, "ignoreWords", []),
    strict: readBoolean(config, "strict", false),
  };
}

function listForUpdate(
  config: vscode.WorkspaceConfiguration,
  key: "userWords" | "ignoreWords",
  target: vscode.ConfigurationTarget,
): string[] {
  const inspected = config.inspect<unknown>(key);
  if (target === vscode.ConfigurationTarget.Global) return readStringArrayValue(inspected?.globalValue);
  if (inspected?.workspaceValue !== undefined) return readStringArrayValue(inspected.workspaceValue);
  return readStringArrayValue(config.get<unknown>(key));
}

function readBoolean(config: vscode.WorkspaceConfiguration, key: string, fallback: boolean): boolean {
  const value = config.get<unknown>(key);
  return typeof value === "boolean" ? value : fallback;
}

function readNumber(config: vscode.WorkspaceConfiguration, key: string, fallback: number): number {
  const value = config.get<unknown>(key);
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function readString(config: vscode.WorkspaceConfiguration, key: string, fallback: string): string {
  const value = config.get<unknown>(key);
  return typeof value === "string" ? value : fallback;
}

function readStringArray(
  config: vscode.WorkspaceConfiguration,
  key: string,
  fallback: readonly string[],
): string[] {
  const value = config.get<unknown>(key);
  return Array.isArray(value) ? readStringArrayValue(value) : [...fallback];
}

function readStringArrayValue(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function toSeverity(name: string): vscode.DiagnosticSeverity {
  switch (name) {
    case "Error":
      return vscode.DiagnosticSeverity.Error;
    case "Warning":
      return vscode.DiagnosticSeverity.Warning;
    case "Hint":
      return vscode.DiagnosticSeverity.Hint;
    default:
      return vscode.DiagnosticSeverity.Information;
  }
}

function skipMessage(reason: SkipReason, document: vscode.TextDocument): string {
  switch (reason) {
    case "disabled":
      return "Bengali Spell Checker is turned off.";
    case "scheme":
      return "Bengali Spell Checker does not check this document.";
    case "language":
      return `Bengali Spell Checker is not enabled for language "${document.languageId}".`;
    case "size":
      return "This document is over the Bengali Spell Checker size limit.";
  }
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.stack ?? error.message;
  return String(error);
}

// The bundled glue is built with `--omit-default-module-path`, so the bytes have to be passed in.
// Desktop and web both read dist/ through the workspace file system.
async function loadChecker(context: vscode.ExtensionContext): Promise<SpellChecker> {
  const [wasm, aff, dic] = await Promise.all([
    readExtensionFile(context, "bengali_spell_checker_wasm_bg.wasm"),
    readExtensionFile(context, "bn_BD.aff"),
    readExtensionFile(context, "bn_BD.dic"),
  ]);
  const [freqBytes, variantsBytes, removalsBytes, namesBytes, compoundsBytes] = await Promise.all([
    readOptionalExtensionFile(context, "bn_BD.freq"),
    readOptionalExtensionFile(context, "bn_BD.variants"),
    readOptionalExtensionFile(context, "bn_BD.removals"),
    readOptionalExtensionFile(context, "bn_BD.names"),
    readOptionalExtensionFile(context, "bn_BD.compounds"),
  ]);
  const decoder = new TextDecoder("utf-8");
  const dictionary: DictionaryData = {
    aff: decoder.decode(aff),
    dic: decoder.decode(dic),
  };
  if (freqBytes !== undefined) dictionary.freq = decoder.decode(freqBytes);
  if (variantsBytes !== undefined) dictionary.variants = decoder.decode(variantsBytes);
  if (removalsBytes !== undefined) dictionary.removals = decoder.decode(removalsBytes);
  if (namesBytes !== undefined) dictionary.names = decoder.decode(namesBytes);
  if (compoundsBytes !== undefined) dictionary.compounds = decoder.decode(compoundsBytes);
  return createSpellChecker(dictionary, { wasm: Uint8Array.from(wasm) });
}

function readOptionalExtensionFile(
  context: vscode.ExtensionContext,
  name: string,
): Thenable<Uint8Array | undefined> {
  return readExtensionFile(context, name).then(
    (bytes) => bytes,
    () => undefined,
  );
}

function readExtensionFile(context: vscode.ExtensionContext, name: string): Thenable<Uint8Array> {
  return vscode.workspace.fs.readFile(vscode.Uri.joinPath(context.extensionUri, "dist", name));
}
