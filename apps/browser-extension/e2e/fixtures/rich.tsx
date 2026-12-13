import { createEmptyHistoryState, registerHistory } from "@lexical/history";
import { registerPlainText } from "@lexical/plain-text";
import { $getRoot, createEditor } from "lexical";
import { history, undo, redo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { schema } from "prosemirror-schema-basic";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { useState } from "react";
import { createRoot } from "react-dom/client";

declare global {
  interface Window {
    lexicalText: () => string;
    prosemirrorText: () => string;
  }
}

// Lexical, as used by Facebook and WhatsApp Web.
const lexicalRoot = document.getElementById("lexical") as HTMLElement;
const lexical = createEditor({ namespace: "fixture", onError: (error) => console.error(error) });
lexical.setRootElement(lexicalRoot);
registerPlainText(lexical);
registerHistory(lexical, createEmptyHistoryState(), 300);
const lexicalState = document.getElementById("lexical-state") as HTMLElement;
lexical.registerUpdateListener(({ editorState }) => {
  editorState.read(() => {
    lexicalState.textContent = $getRoot().getTextContent();
  });
});
window.lexicalText = () => lexical.getEditorState().read(() => $getRoot().getTextContent());

// ProseMirror, the base of Tiptap and many CMS editors.
const pmState = document.getElementById("prosemirror-state") as HTMLElement;
const view = new EditorView(document.getElementById("prosemirror") as HTMLElement, {
  state: EditorState.create({ schema, plugins: [history(), keymap({ "Mod-z": undo, "Mod-y": redo, "Mod-Shift-z": redo })] }),
  attributes: { class: "editor" },
  dispatchTransaction(transaction) {
    view.updateState(view.state.apply(transaction));
    pmState.textContent = view.state.doc.textContent;
  },
});
window.prosemirrorText = () => view.state.doc.textContent;

// A controlled React textarea: the extension must keep React's state in step.
function Controlled() {
  const [text, setText] = useState("");
  const [line, setLine] = useState("");
  return (
    <>
      <textarea id="react-textarea" value={text} onChange={(event) => setText(event.target.value)} />
      <pre id="react-state" className="state">{text}</pre>
      <input id="react-input" value={line} onChange={(event) => setLine(event.target.value)} />
      <pre id="react-input-state" className="state">{line}</pre>
      <button id="react-clear" type="button" onClick={() => setText("")}>Clear</button>
    </>
  );
}
createRoot(document.getElementById("react") as HTMLElement).render(<Controlled />);

// An editor inside an open shadow root, like many web-component based apps.
const shadow = (document.getElementById("shadow-host") as HTMLElement).attachShadow({ mode: "open" });
shadow.innerHTML = `<div id="shadow-editor" contenteditable="true" style="min-height:80px;padding:10px 12px;border:1px solid #c4c7c5;border-radius:8px"></div>`;

// An about:blank iframe editor, like TinyMCE's classic mode.
const frame = document.getElementById("frame") as HTMLIFrameElement;
const doc = frame.contentDocument as Document;
doc.open();
doc.write(`<!doctype html><html lang="bn"><body contenteditable="true" style="font:18px/1.6 sans-serif;margin:10px"></body></html>`);
doc.close();
