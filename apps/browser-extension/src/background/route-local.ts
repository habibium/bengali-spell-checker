import { EngineHost } from "../engine/host.ts";
import type { EngineRequest, Flag } from "../shared/protocol.ts";
import { readSettings } from "../shared/settings.ts";

/** Firefox: no offscreen API, but its event page can host the engine worker itself. */
const host = new EngineHost(chrome.runtime.getURL("engine/worker.js"), async () => (await readSettings()).words);

export function engine(request: EngineRequest): Promise<Flag[] | string[]> {
  return host.run(request);
}

export function pushWords(words: string[]): Promise<void> {
  return host.syncWords(words);
}
