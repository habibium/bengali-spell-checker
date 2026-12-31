# Privacy practices answers

These answers are for the Chrome Web Store Privacy tab and the Edge Add-ons Privacy page. The two forms ask the same questions. Both dashboards take these answers in English. Every answer is based on the permission table in [../README.md](../README.md#permissions).

## Single purpose

Check the spelling of Bengali text that the user types into text fields on web pages and suggest corrections, entirely on the user's device.

## Permission justifications

### Host permission: content script on `<all_urls>`, all frames

The extension checks Bengali spelling as the user types on any site, so its content script must be on the page before typing starts. The script reads only the text fields the user focuses or types into. It sends that text only to the extension's own spell checking engine through runtime.sendMessage, and it makes no network requests. It runs in all frames because rich editors such as TinyMCE and CKEditor edit inside an iframe. Users can limit it to chosen sites, or to "on click", in the browser's site access menu, and can switch it off per site from the toolbar popup.

### `storage`

Saves the user's settings (strict mode, interface language, sites where checking is off) and their personal dictionary in storage.local, on the device. Per-tab mistake counts for the toolbar badge are kept in storage.session, which the browser clears when it closes.

### `activeTab`

When the content script is not running in a tab (site access set to "on click", or tabs opened before the extension was installed), clicking the toolbar icon lets the popup read that one tab's address and offer "Run in this tab". The grant covers only that tab.

### `scripting`

Used only by "Run in this tab", together with activeTab, to inject the extension's own content script into the current tab. No other code is injected.

### `offscreen` (Chrome and Edge only)

A Manifest V3 service worker cannot start a Web Worker and is stopped after 30 seconds idle. The spell checking engine (WebAssembly plus a 6 MB dictionary) runs in a worker inside an offscreen document, so the dictionary loads once instead of after every idle period. The offscreen document has no UI and loads nothing from the network.

## Remote code

No, the extension does not use remote code. All JavaScript and WebAssembly ship in the package. The extension pages' content security policy is `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'`. `'wasm-unsafe-eval'` is needed only to compile the bundled WebAssembly engine.

## Data usage

The extension does not collect or transmit any user data.

- Tick no data types. Chrome lists personally identifiable information, health, financial and payment, authentication, personal communications, location, web history, user activity and website content. The extension reads the text the user is typing, but only to check it on the device. That text never leaves the browser and is not stored.
- If a reviewer says on-device reading of form text counts as "Website content", tick that box only. The justification is: "Text typed into fields is read on the device to check its spelling. It is never stored, transmitted or shared."
- Tick all three certifications:
  - I do not sell or transfer user data to third parties, outside of the approved use cases.
  - I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
  - I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Privacy policy URL

https://bnspell.habibium.com/privacy/

The Bengali version is at https://bnspell.habibium.com/bn/privacy/. It states the Limited Use commitment that the Chrome Web Store user data policy asks for.

## Firefox

The Firefox manifest declares `browser_specific_settings.gecko.data_collection_permissions: { required: ["none"] }`. Firefox shows this to the user at install time, so AMO has no separate data form. Use the same privacy policy URL on the AMO listing.
