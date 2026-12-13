import { EngineHost } from "../engine/host.ts";
import { respond, unwrap, type OffscreenRequest, type Reply, type WordsRequest } from "../shared/protocol.ts";

// Offscreen documents get only chrome.runtime, so the word list comes from the background.
const host = new EngineHost(chrome.runtime.getURL("engine/worker.js"), async () =>
  unwrap(await chrome.runtime.sendMessage<WordsRequest, Reply<string[]>>({ target: "background", type: "words" })),
);

chrome.runtime.onMessage.addListener((message: Partial<OffscreenRequest>, _sender, sendResponse) => {
  if (message.target !== "offscreen") return false;
  if (message.type === "engine" && message.request) {
    const request = message.request;
    return respond(() => host.run(request), sendResponse);
  }
  if (message.type === "words" && message.words) {
    const words = message.words;
    return respond(() => host.syncWords(words), sendResponse);
  }
  return false;
});
