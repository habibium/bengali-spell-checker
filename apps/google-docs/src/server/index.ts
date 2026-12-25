import type { Opening, Replaced, Outcome, Section, Settings, SettingsPatch, Target } from "../shared/protocol.ts";
import { listTabs, readSections, replaceTargets, selectTarget } from "./document.ts";
import { readSettings, writeSettings } from "./settings.ts";

const TITLE = { bn: "বাংলা বানান যাচাই", en: "Bengali Spell Checker" };
const MENU = { bn: "বানান যাচাই করুন", en: "Check spelling" };

export function onInstall(event: GoogleAppsScript.Events.AddonOnInstall): void {
  onOpen(event);
}

export function onOpen(event?: { authMode: GoogleAppsScript.Script.AuthMode }): void {
  // Before the first use in a document, Apps Script lets onOpen add menu items and nothing else.
  const mayRead = event !== undefined && event.authMode !== ScriptApp.AuthMode.NONE;
  const lang = mayRead ? readSettings().lang : "bn";
  DocumentApp.getUi().createAddonMenu().addItem(MENU[lang], "showSidebar").addToUi();
}

export function showSidebar(): void {
  const page = HtmlService.createHtmlOutputFromFile("Sidebar").setTitle(TITLE[readSettings().lang]);
  DocumentApp.getUi().showSidebar(page);
}

// The functions below are called from the sidebar with google.script.run.

export function openDocument(): Opening {
  return { settings: readSettings(), tabs: listTabs(DocumentApp.getActiveDocument()) };
}

export function readTab(tab: string): Section[] {
  return readSections(DocumentApp.getActiveDocument(), tab);
}

export function selectWord(target: Target): Outcome {
  return selectTarget(DocumentApp.getActiveDocument(), target);
}

export function replaceWords(targets: Target[], replacement: string): Replaced {
  return replaceTargets(DocumentApp.getActiveDocument(), targets, replacement);
}

export function saveSettings(patch: SettingsPatch): Settings {
  return writeSettings(patch);
}

export function enginePart(index: number): string {
  return HtmlService.createHtmlOutputFromFile(`Engine${index}`).getContent();
}
