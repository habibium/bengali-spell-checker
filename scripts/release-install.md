## Install

- npm: `npm install bengali-spell-checker`
- CLI: `cargo install bnspell-cli`
- VS Code: [Marketplace](https://marketplace.visualstudio.com/items?itemName=habibium.bengali-spell-checker-vscode) and [Open VSX](https://open-vsx.org/extension/habibium/bengali-spell-checker-vscode)
- Browser extension for Chrome, Edge and Firefox: [install guide](https://bnspell.habibium.com/en/browser-extension/). `bnspell-chrome.zip` and `bnspell-firefox.zip` below are the same packages the stores get.
- Web demo: https://bnspell.habibium.com
- API: https://bnspell-api.habibium.com/docs
- Dictionary for other software: `bn_BD-hunspell.zip` (Hunspell, for macOS, Linux and Firefox), `bn_BD.oxt` (LibreOffice) and `bn_BD-words.zip` (plain word lists), attached below. [How to install them](https://github.com/habibium/bengali-spell-checker/blob/main/docs/dictionary-install.md).

The `bnspell` binary embeds the dictionary. `--dict DIR` or `BNSPELL_DICT` loads a different dictionary directory. Each archive also holds the project `LICENSE` and the dictionary's license files in `licenses/bn_BD/`.
