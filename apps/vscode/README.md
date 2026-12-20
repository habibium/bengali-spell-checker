# Bengali Spell Checker

Offline Bengali spell checking for Visual Studio Code. Misspellings come from the WebAssembly checker and the bundled Hunspell dictionary. The same extension runs on the desktop and in VS Code for the Web.

Search for **Bengali Spell Checker** in the Extensions view. The publisher id is `habibium`. You can also install a `.vsix` with `code --install-extension`.

Requires Visual Studio Code 1.146.0 or newer. Checking does not call a server.

The bundled word list is the Bengali (Bangladesh) spellchecking dictionary by Jacob Thomas, licensed GPL-2.0-or-later.

## Features

- Marks misspelled Bengali words in open editors. Checks run when you open a file, when the file changes (after 300 ms), and when a setting changes. Documents longer than the size limit are skipped. Diagnostics are removed when the file is closed.
- Quick fixes offer the top five suggestions (`Change to …`), **Add to user dictionary**, and **Ignore in this workspace**.
- The status bar shows how many misspellings are in the active document while checking is on.

## Commands

- **Bengali Spell Checker: Check current document** checks the active editor immediately.
- **Bengali Spell Checker: Toggle** turns checking on or off.
- **Bengali Spell Checker: Add word** adds the selected word to the user dictionary. It is also on the editor context menu when text is selected.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `bengaliSpellChecker.enabled` | `true` | Turn checking on or off. |
| `bengaliSpellChecker.languages` | plaintext, markdown, latex, html, restructuredtext, git-commit | Language ids to check. `"*"` checks every language. |
| `bengaliSpellChecker.severity` | `Information` | `Error`, `Warning`, `Information`, or `Hint`. |
| `bengaliSpellChecker.maxDocumentSize` | `1000000` | Skip documents longer than this many characters. |
| `bengaliSpellChecker.userWords` | `[]` | Words accepted in every workspace. Stored in user settings. |
| `bengaliSpellChecker.ignoreWords` | `[]` | Words accepted in the current workspace. |
| `bengaliSpellChecker.strict` | `true` | Flag widely used spellings and suggest the Bangla Academy form. Turn off to accept them. |

Changing `userWords` or `ignoreWords` updates the running checker. Removing a word makes it misspelled again, unless it is still in the other list.

Load time is written to the **Bengali Spell Checker** output channel.

## Using it with Code Spell Checker

[Code Spell Checker](https://marketplace.visualstudio.com/items?itemName=streetsidesoftware.code-spell-checker) (cSpell) checks every script with its English dictionary, so it marks each Bengali word as `Unknown word`. To let this extension handle Bengali text, add the Bengali block (U+0980 to U+09FF) and the zero-width joiner and non-joiner to cSpell's ignore patterns in your user `settings.json`:

```json
"cSpell.ignoreRegExpList": ["/[\\u0980-\\u09FF\\u200C\\u200D]+/gu"]
```

If the list already has entries, add the pattern to it. cSpell keeps checking English and code.

## License

GPL-3.0-only. See [LICENSE](LICENSE).
