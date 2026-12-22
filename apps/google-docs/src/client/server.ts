import type { Opening, Outcome, Replaced, Section, Settings, SettingsPatch, Target } from "../shared/protocol.ts";

export interface Server {
  openDocument(): Promise<Opening>;
  readTab(tab: string): Promise<Section[]>;
  selectWord(target: Target): Promise<Outcome>;
  replaceWords(targets: Target[], replacement: string): Promise<Replaced>;
  saveSettings(patch: SettingsPatch): Promise<Settings>;
  enginePart(index: number): Promise<string>;
}

type Runner = {
  withSuccessHandler(done: (value: never) => void): Runner;
  withFailureHandler(failed: (error: Error) => void): Runner;
} & Record<keyof Server, (...args: unknown[]) => void>;

declare const google: { script: { run: Runner } };

const call =
  (name: keyof Server) =>
  (...args: unknown[]): Promise<never> =>
    new Promise((resolve, reject) => {
      google.script.run.withSuccessHandler(resolve).withFailureHandler(reject)[name](...args);
    });

export const server: Server = {
  openDocument: call("openDocument"),
  readTab: call("readTab"),
  selectWord: call("selectWord"),
  replaceWords: call("replaceWords"),
  saveSettings: call("saveSettings"),
  enginePart: call("enginePart"),
};
