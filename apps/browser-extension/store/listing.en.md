# Store listing: English

Paste these into the English (en) listing in each store's dashboard. The name and the summary come from the extension's `_locales/en/messages.json`; to change them, edit that file and release a new version.

AMO has no Bengali listing locale. Its English listing carries this description followed by the Bengali one, and the Firefox listing workflow sends it through `scripts/amo-listing.mjs`, with the name `Bangla Spell Checker (বাংলা স্পেল চেকার)`.

## Name

Bangla Spell Checker

## Summary

Chrome allows 132 characters, Firefox 250. This is 128, so it fits all three stores.

Bengali spell checking on Facebook, Gmail, WhatsApp Web and every other site. Fully offline: your text never leaves your device.

## Description

Edge requires at least 250 characters. Copy the block as it is.

```text
Bangla Spell Checker puts a red wavy underline under misspelled Bengali (Bangla) words while you type on any website: Facebook posts, Gmail, WhatsApp Web, Google Forms, Wikipedia and ordinary text boxes.

What it does
• Click or right-click an underlined word to see suggestions. With the caret in the word, Ctrl+. (⌘. on macOS) opens the same menu.
• Replace a word in one click. The change goes through the site's own editor, so Ctrl+Z undoes it.
• Ignore a word on the current page, or add it to your dictionary so it is accepted on every site.
• Strict mode, on by default, adds an orange underline to spellings that differ from the Bangla Academy standard (such as জানুয়ারী) and suggests the Academy form (জানুয়ারি). Turn it off from the toolbar icon to accept those spellings.
• The toolbar icon shows how many mistakes are on the page. From there you can turn checking off or on for a site.
• The extension's own text can be in Bengali or English.

Privacy
The spell checking engine and the dictionary ship inside the extension. Your text is checked on your computer. The extension makes no network requests and collects no data.

Dictionary
More than 100,000 root words from Jacob Thomas's bn_BD dictionary, plus more than 19,800 names of people, places and organizations. Suggestions are ranked by how often each word appears on Bengali Wikipedia.

Where it does not work
• Google Docs, Sheets and Slides draw text on a canvas, so no extension can underline words there. Google Forms works.
• Password, email, URL and number fields are skipped, as are fields that turn spell checking off (most code editors do).
• Real-word mistakes, such as পরে written for পড়ে, are not caught: both are correct words.

Free and open source (GPL-3.0).
Source code: https://github.com/habibium/bengali-spell-checker
Website: https://bnspell.habibium.com
```

## Category

| Store | Category |
| --- | --- |
| Chrome Web Store | Workflow & Planning |
| Firefox Add-ons | Language Support |
| Edge Add-ons | Productivity |

## Screenshots

`store/screenshots/en/` has four 1280x800 images. Upload them in order. Run `pnpm --filter browser-extension store:shots` to retake them.

## Edge search terms

At most 7 terms of up to 30 characters each.

- Bengali spell checker
- Bangla spell check
- Bengali spelling
- Bangla dictionary
- Bangla Academy spelling
- Offline spell checker
- বাংলা বানান
