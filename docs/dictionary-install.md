# Install the Bengali dictionary in other programs

Bengali Spell Checker's dictionary also comes in standard formats, so programs on your computer can check Bengali spelling. This page explains, for each system, what works and how to set it up.

Download the files from the latest release on the [releases page](https://github.com/habibium/bengali-spell-checker/releases/latest).

| File | Use it for |
| --- | --- |
| `bn_BD.oxt` | LibreOffice on Windows, macOS and Linux |
| `bn_BD-hunspell.zip` | macOS, Linux, and Firefox on any computer |
| `bn_BD-words.zip` | Programs that only accept a plain list of words |

Each download contains `NOTICE.txt` and the license files. The dictionary is free software under the GNU General Public License, version 3.

Last checked in December 2026. Each step below says whether we tested it ourselves or took it from the program's documentation or source code.

## What works where

| Where | Works? | How |
| --- | --- | --- |
| LibreOffice (Windows, macOS, Linux) | Yes. Tested with LibreOffice 26.8 on Linux. | [Install `bn_BD.oxt`](#libreoffice) |
| macOS apps such as TextEdit, Mail and Safari | Probably. Reported to work, but not tested by us. | [Copy two files into a folder](#macos) |
| Google Chrome on macOS | Probably, through the macOS spell checker. Not tested by us. | [Same as macOS](#macos) |
| Linux apps such as gedit and other GNOME apps | Yes, through Enchant. Taken from Enchant's documentation and source; not tested by us. | [Copy two files into a folder](#linux) |
| Firefox on Windows, macOS and Linux | Yes, with a hidden setting. Taken from Firefox's source; not tested by us. A one-click add-on is not available yet. | [Firefox](#firefox) |
| Thunderbird | Yes, the same way as Firefox. | [Firefox](#firefox) |
| Windows itself, Microsoft Edge, Chrome on Windows | No. Windows has no documented way to add this kind of dictionary. | [Windows](#windows) |
| Google Chrome and Chromium on Linux | No. Chrome on Linux has no Bengali spelling support at all. | [Linux](#chrome-and-chromium-on-linux) |
| Microsoft Word | No. Word does not read these files. | [Microsoft Word](#microsoft-word) |
| Android, iPhone and iPad | No. A dictionary file cannot change spelling on a phone. | [Phones and tablets](#android-iphone-and-ipad) |

For Chrome, Edge and Firefox on a computer, the project also has a [browser extension](https://bnspell.habibium.com/en/browser-extension/). It brings its own dictionary, so it needs none of these files.

## LibreOffice

Tested: LibreOffice 26.8 on Linux installed `bn_BD.oxt` and used it to check Bengali words, including compound words and suggestions. The extension asks for LibreOffice 7.0 or newer.

1. Download `bn_BD.oxt`.
2. Open LibreOffice. Choose **Tools > Extensions**. In older versions this is **Tools > Extension Manager**.
3. Click **Add**, choose `bn_BD.oxt`, and click **Open**. If LibreOffice asks, choose **Only for me**.
4. Close LibreOffice completely and open it again.

Then tell LibreOffice that your text is Bengali:

1. Choose **Tools > Options > Languages and Locales > General** (on a Mac: **LibreOffice > Settings > Languages and Locales > General**).
2. Under **Default languages for documents**, set **Complex text layout** to **Bengali (Bangladesh)**. If you do not see that line, tick the option for complex or bidirectional text on the same page first.
3. For text you have already typed, select it and choose **Tools > Language > For Selection**, then **Bengali (Bangladesh)**. If it is not in the list, choose **More…** and pick it there. Use **For All Text** instead to change the whole document.

Words with a red wavy line are misspelled. Right-click one to see suggestions.

Good to know:

- Recent LibreOffice versions can include another, older Bengali dictionary. When two Bengali dictionaries are installed, LibreOffice accepts a word if either of them accepts it. Some mistakes that this dictionary catches may then not be marked. On Windows, the older dictionary can be removed by running the LibreOffice installer again, choosing **Modify**, and turning off **Optional Components > Dictionaries > Bengali**. On Linux, it is usually the `hunspell-bn` package.
- To remove this dictionary, open **Tools > Extensions**, select **Bengali Spell Checker (bn_BD)** and click **Remove**.

Sources: [Extension dialog](https://help.libreoffice.org/latest/en-US/text/shared/01/packagemanager.html), [choosing the text language](https://help.libreoffice.org/latest/en-US/text/shared/guide/language_select.html), [Tools > Language](https://help.libreoffice.org/latest/en-US/text/shared/01/06010500.html), [how LibreOffice combines dictionaries](https://github.com/LibreOffice/core/blob/master/lingucomponent/source/spellcheck/spell/sspellimp.cxx).

## macOS

Not tested by us. Apple does not document this. Several dictionary projects report that macOS 10.6 and later use Hunspell dictionaries placed in a `Spelling` folder in your Library. One user has reported that it did not work on macOS 15 Sequoia.

1. Download `bn_BD-hunspell.zip` and double-click it to unzip it.
2. In Finder, choose **Go > Go to Folder…**, type `~/Library/Spelling` and press Return. If Finder says the folder does not exist, go to `~/Library` instead and create a new folder named `Spelling`.
3. Copy `bn_BD.aff` and `bn_BD.dic` into that folder. Keep the file names exactly as they are.
4. Log out and log in again, or restart the Mac.
5. Open **System Settings > Keyboard**. Under **Text Input**, click **Edit…**. In the **Spelling** menu, choose the Bengali entry. It may appear near the bottom of the list, marked "(Library)".

Reports say a dictionary added this way is not used by the **Automatic by Language** setting, so choose Bengali by name. Apps that use the macOS spell checker, such as TextEdit, Mail and Safari, should then check Bengali. Google Chrome on macOS also uses the macOS spell checker. Firefox does not: see [Firefox](#firefox).

Sources: [Apple: spelling settings on Mac](https://support.apple.com/guide/mac-help/typing-suggestions-correct-mistakes-mac-mchlp2299/mac), [Apple: NSSpellServer](https://developer.apple.com/documentation/foundation/nsspellserver), [wooorm/dictionaries: use with macOS](https://github.com/wooorm/dictionaries#example-use-with-macos), [Chromium uses the macOS spell checker](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/browser/spellcheck_platform_mac.mm).

## Windows

Windows cannot use this dictionary for the whole system. Microsoft documents only plain word lists for the Windows spell checker. Adding a new spelling language to Windows needs a separate program. Microsoft Edge and Google Chrome on Windows use the Windows spell checker, so they cannot use this dictionary either.

On Windows you can use this dictionary in:

- [LibreOffice](#libreoffice);
- [Firefox and Thunderbird](#firefox).

Sources: [Windows spell checking API](https://learn.microsoft.com/en-us/windows/win32/intl/about-the-spell-checker-api), [Edge uses Windows spellcheck](https://blogs.windows.com/msedgedev/2020/05/28/improved-spellcheck-microsoft-edge-83/), [Chromium on Windows](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/spellcheck.md).

## Linux

Most Linux programs that check spelling use Hunspell, often through a library called Enchant. GNOME apps (for example gedit and other apps that use gspell) use Enchant.

For all users of the computer (needs administrator rights):

1. Download `bn_BD-hunspell.zip` and unzip it.
2. Open a terminal in the unzipped folder and run:

   ```sh
   sudo cp bn_BD.aff bn_BD.dic /usr/share/hunspell/
   ```

   If your system already has a `bn_BD` dictionary from a package such as `hunspell-bn`, this replaces it until that package is updated. Remove the package first if you want to keep this one.

For your user only:

```sh
mkdir -p ~/.config/enchant/hunspell
cp bn_BD.aff bn_BD.dic ~/.config/enchant/hunspell/
```

Programs that use Enchant read that folder. The `hunspell` command reads `~/.local/share/hunspell` instead, but only from version 1.7.6 (released in 2026).

Restart the program, then choose Bengali (Bangladesh) as its spelling language.

Sources: [Enchant manual](https://github.com/rrthomas/enchant/blob/main/lib/enchant.5.in.in), [Enchant's Hunspell folders](https://github.com/rrthomas/enchant/blob/main/providers/enchant_hunspell.cpp), [hunspell 1.7.6 search path](https://github.com/hunspell/hunspell/blob/v1.7.6/src/tools/hunspell.cxx).

### Chrome and Chromium on Linux

Not possible. Chrome on Linux uses its own list of supported spelling languages, and Bengali is not on it. Chrome ignores dictionary files that you add yourself.

Source: [Chromium's supported spelling languages](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/common/spellcheck_common.cc).

## Firefox

Firefox has its own spell checker. It does not use the macOS or Windows one.

A Firefox add-on for this dictionary is not available yet: Firefox installs a dictionary add-on only after Mozilla has checked and signed it. Until then, you can point Firefox at the two dictionary files. This uses a hidden Firefox setting, so follow the steps carefully.

1. Download `bn_BD-hunspell.zip` and unzip it into a folder that you will keep, for example a folder named `bn_BD-dictionary` in your Documents folder.
2. In Firefox, type `about:config` in the address bar and press Enter. Accept the warning.
3. In the search box, type `spellchecker.dictionary_path`.
4. Choose **String** and click **+**. As the value, enter the full path of the folder from step 1, for example:
   - Windows: `C:\Users\YourName\Documents\bn_BD-dictionary`
   - macOS: `/Users/yourname/Documents/bn_BD-dictionary`
   - Linux: `/home/yourname/Documents/bn_BD-dictionary`
5. Restart Firefox.
6. Right-click inside a text box, choose **Languages**, and tick **Bengali (Bangladesh)**.

Thunderbird uses the same spell checker as Firefox and accepts the same setting under **Settings > General > Config Editor**.

Firefox for Android cannot use dictionaries.

Sources: [Firefox reads `spellchecker.dictionary_path`](https://github.com/mozilla-firefox/firefox/blob/main/extensions/spellcheck/hunspell/glue/mozHunspell.cpp), [dictionary add-ons must be signed](https://github.com/mozilla-firefox/firefox/blob/main/toolkit/mozapps/extensions/internal/XPIDatabase.sys.mjs), [Mozilla: dictionaries in add-ons](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/dictionaries), [Firefox for Android has no spell checker engine](https://bugzilla.mozilla.org/show_bug.cgi?id=1863689).

## Microsoft Word

Word does not read Hunspell files, so it cannot use `bn_BD-hunspell.zip` or `bn_BD.oxt`.

- **Word for Windows** has its own Bengali spell checker from Microsoft. Install the Bangla (Bangladesh) language pack for Office, then set your text's language to Bangla. See [Language Accessory Pack for Microsoft 365](https://support.microsoft.com/en-us/office/language-accessory-pack-for-microsoft-365-82ee1236-0f9a-45ee-9c72-05b026ee809f).
- **Word for Mac** has no Bengali spell checker, and you cannot add one. See [proofing tools in Office for Mac](https://support.microsoft.com/en-us/office/proofing-tools-available-in-office-for-mac-e175007d-193d-4efc-afce-5e27a59f1057).

Word's custom dictionaries are lists of extra words that Word should accept. They are not a way to add a language, and our word list does not suit them:

- Microsoft does not publish a size limit for current versions of Word. The only official figure, 5,000 words or 64 KB per custom dictionary, is from Word 95. Users still report "custom dictionary is full" errors.
- Microsoft does not document the file encoding. Users report that the file must be saved as Unicode (UTF-16 little-endian), not UTF-8.
- Our full word list has about 7.6 million words, and even the common-word list has about 100,000.

If Word marks a correct Bengali word as wrong, right-click it and choose **Add to Dictionary**.

Sources: [Add or edit words in a spell check dictionary](https://support.microsoft.com/en-us/office/add-or-edit-words-in-a-spell-check-dictionary-56e5c373-29f8-4d11-baf6-87151725c0dc), [Word 95 custom dictionary limit (KB177954)](https://ftp.zx.net.nz/pub/archive/ftp.microsoft.com/MISC/KB/en-us/177/954.HTM), [Editor language availability](https://support.microsoft.com/en-us/office/editor-s-spelling-grammar-and-refinement-availability-by-language-ecd60e9f-6b2e-4070-b30c-42efa6cff55a).

## Android, iPhone and iPad

A dictionary file cannot add spell checking to a phone or tablet.

- **Android** checks spelling through a spell checker app or your keyboard app, which you choose in Settings. Using this dictionary would need a separate Android app. Your keyboard's personal dictionary accepts words one at a time.
- **iPhone and iPad** do not let apps add a spelling language. A third-party keyboard can suggest words from its own list, but only while you type with that keyboard, not as red underlines across the system.

Sources: [Android spell checker framework](https://developer.android.com/develop/ui/views/touch-and-input/spell-checker-framework), [Android user dictionary](https://developer.android.com/reference/android/provider/UserDictionary), [Apple: custom keyboards](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/CustomKeyboard.html), [Apple: UILexicon](https://developer.apple.com/documentation/uikit/uilexicon).

## The word lists

`bn_BD-words.zip` contains two plain text files, one word per line, in UTF-8:

- `bn_BD-words-common.txt` has about 100,000 words found in Bengali Wikipedia, most frequent first.
- `bn_BD-words.txt` has every form the dictionary accepts, about 7.6 million lines and 270 MB once unzipped. Words found in Wikipedia come first.

Use them with programs that only accept a list of words. Many such programs limit the size of the list. In that case, use the first lines of `bn_BD-words-common.txt`. The lists do not contain every compound word that the full checker accepts, so a program that reads Hunspell files will do better with `bn_BD-hunspell.zip`.

## Differences from the Bengali Spell Checker app

These files accept and reject the same words as Bengali Spell Checker's non-strict mode in almost every case. In our test on 39,994 random words from Bengali Wikipedia, the two disagreed on 8. Hunspell programs differ in a few ways:

- Suggestions are not sorted by how common a word is, so the right correction is sometimes lower in the list.
- There is no strict mode for flagging older spellings such as শ্রেণী. They are accepted, as in non-strict mode. Strict mode, the app's default, flags them.
- Programs decide for themselves where words start and end. Some may split a word at an unusual character.

Report wrong or missing words at <https://github.com/habibium/bengali-spell-checker/issues>.
