# Bengali spell checking in native operating systems

This plan covers adding the Rust engine in `crates/bengali-spell-checker` to the spell checkers built into Android, Windows, macOS, iOS and Linux. The [browser extension](../apps/browser-extension/README.md) covers Chrome, Edge and Firefox on computers, so this plan covers only the operating systems.

Sources were checked on 2026-12-13. Each claim links to Microsoft Learn, Android Developers, Apple Developer, the vendor's support pages, or the source code it describes. Each claim's evidence is labeled:

- **official**: the vendor's documentation says it;
- **source**: read in source code;
- **third-party**: only forums, blogs or other non-vendor reports say it;
- **inference**: our reading of the sources above, not stated anywhere;
- **not found**: we looked and found nothing.

Anything marked **test** has not been tried on a real device.

## Summary

| Platform | Can we plug in as the system spell checker? | What it reaches | Effort |
| --- | --- | --- | --- |
| Android | Yes, as a `SpellCheckerService` app, but only one can be active, for all languages. [Our app](#android) uses an accessibility service instead. | EditText and TextView in most apps, Android WebView, Chrome for Android | M |
| Windows | Yes, as a COM spell-check provider. Microsoft documents this and allows per-user installs. Adding a language Windows lacks has to be tested. | Chrome 87+ and Edge 83+ on Windows, and built-in Windows text controls. Not Electron, Firefox or Office. | M to L |
| macOS | Yes, as an `NSSpellServer` app. The modern registration format is undocumented. | Cocoa text views, Safari and WKWebView, Chrome, and Electron apps. Not Firefox or Word. | M |
| iOS | No. There is no API to provide a spell checker. A custom keyboard or an action extension is the only option. | Only our own keyboard's suggestion bar, or text that a host app hands to an action extension | L (keyboard), S to M (action) |
| Linux | It already works through the exported Hunspell files. A native provider is not worth building. | GNOME (gspell, libspelling), WebKitGTK, KDE, LibreOffice, Firefox | S (fixes to the files we ship) |

Recommended order: Android, then Windows, then the small Linux fixes, then macOS. iOS comes last. The reasons are in [Recommended build order](#recommended-build-order).

## What every platform gets from the engine

These facts come from this repository and decide how the engine is embedded everywhere.

- `SpellChecker::embedded()` (feature `embedded-dictionary`) builds a checker from the dictionary compiled into the binary. See [`embedded.rs`](../crates/bengali-spell-checker/src/embedded.rs).
  - The seven dictionary files add up to 6,033,225 bytes, or 1,218,467 bytes with `gzip -9`. Measured on 2026-12-13.
  - The release `bnspell` binary, which embeds them, is 9.4 MB on x86_64 Linux.
- Read-only calls are `correct_with`, `suggest_with` and `check_with`. Each takes `&self` and a `strict` flag, so one shared checker can serve concurrent callers. `add` and `remove` need `&mut self`, so a shared instance needs a lock. That `SpellChecker` is `Send + Sync` is an inference: the first milestone should add a compile-time assertion.
- `check_with` returns tokens with UTF-16 offsets (`start_utf16`, `end_utf16`). See [`tokenize.rs`](../crates/bengali-spell-checker/src/tokenize.rs). Android passes Java strings and Windows passes `LPCWSTR`, and both count in UTF-16 code units, so no offset conversion is needed on either.
- Native performance on a desktop, with every table loaded, from [`BENCHMARKS.md`](../BENCHMARKS.md):
  - load in about 120 ms;
  - RSS about 19 MB after loading, 29 MB at its peak;
  - suggest about 34 ms median and 91 ms at the 95th percentile.

  Checking takes about 2 to 3 µs per word (`bnspell eval`, 2026-12-22).

  Phone numbers are unknown and must be measured (**test**).
- The license is GPL-3.0-only, and the word list is GPL-2.0-or-later from third parties (see `crates/bengali-spell-checker/dictionary/Copyright`). This matters for the Apple App Store; see [iOS](#ios).

## Android

The app is in [`apps/android`](../apps/android/README.md). It does **not** use the system spell checker described below. An accessibility service shows a button above the keyboard instead.

Why, from tests on an Android 17 emulator with Gboard 18 on 2026-12-29 (**tested**):

- Gboard is itself the system spell checker. Android runs one checker for all languages, so choosing ours switches off English, and another app cannot call Gboard's.
- Gboard can import a word list, but a list only adds words. It cannot make Gboard reject a spelling it already accepts. On 150 misspellings from `eval/data/wiki-typos.tsv`, Gboard flagged 73 and our strict mode 140. On their corrections, Gboard flagged 7 and ours none.
- The "Process text" item in the selection menu does not appear in Google Messages, because the app you type in has to declare it.
- A second keyboard that only fixes spelling works, but people have to switch keyboards for every check.
- An accessibility service can read the field and type into it while the user's own keyboard stays open. From Android 13, `FLAG_INPUT_METHOD_EDITOR` gives it the same connection a keyboard has. It also reaches Jetpack Compose fields, which never call a spell checker.

The cost is a strong permission. Google Play accepts it only with a declaration and in-app consent. Android 13 and later first refuse it to apps that were downloaded directly, Play Protect may block their install, and Advanced Protection blocks the permission completely.

The rest of this section is the original plan. Notes marked **tested** come from an Android 17 emulator on 2026-12-22.

### What is possible

A third-party app can provide the system spell checker.

- The service extends `SpellCheckerService` and is declared with:
  - the `android.permission.BIND_TEXT_SERVICE` permission;
  - the `android.service.textservice.SpellCheckerService` intent action;
  - an `android.view.textservice.scs` meta-data entry pointing to an XML file of `<subtype>` entries.

  (**official**: [Spelling checker framework](https://developer.android.com/develop/ui/views/touch-and-input/spell-checker-framework)). The system skips a service that does not require the permission (**source**: `TextServicesManagerService.java` in [frameworks/base](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/services/core/java/com/android/server/textservices/TextServicesManagerService.java)).
- AOSP has working examples:
  - `SampleSpellCheckerService` and `HelloSpellChecker` in [development/samples/SpellChecker](https://android.googlesource.com/platform/development/+/refs/heads/main/samples/SpellChecker/);
  - LatinIME's `AndroidSpellCheckerService` ([manifest](https://android.googlesource.com/platform/packages/inputmethods/LatinIME/+/refs/heads/main/java/AndroidManifest.xml)).

  (**source**)
- Session callbacks "will be called in series on another thread", which is the binder thread, not the main thread (**official**: [SpellCheckerService.Session](https://developer.android.com/reference/android/service/textservice/SpellCheckerService.Session)).
- Only one spell checker is active per user. The choice is stored in the hidden secure settings `selected_spell_checker`, `selected_spell_checker_subtype` and `spell_checker_enabled` (**source**: [`Settings.java`](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/provider/Settings.java)).
- The system never picks a third-party checker on its own. The automatic default considers only pre-installed checkers: "Filter the spell checker list to remove spell checker services that are not pre-installed" (**source**: `findAvailSystemSpellCheckerLocked` in `TextServicesManagerService.java`).
- Android has Bengali system locales. `bn-BD` and `bn-IN` are in `core/res/res/values/locale_config.xml` (**source**). Whether a given phone's firmware offers them is up to the manufacturer.

### Language selection

Language selection is the main trap on Android.

- The spell checker language comes from the spell checker's own setting, not from the keyboard language. `TextView` asks `getCurrentSpellCheckerSubtype(true)` and uses its locale (**source**: `TextView.java`, `updateTextServicesLocaleLocked`). A TODO in that code says the keyboard locale is not yet followed.
- In the default mode, labelled "Use system language" or "Use system languages", the subtype is matched only against the system locale ("subtypeHashCode == 0 means spell checker language settings is "auto""; **source**: `TextServicesManagerService.java`). Only the first system language counts (**tested**).
  - Take a phone set to English with a checker that declares only Bengali. Here no subtype matches. `SpellChecker.resetSession()` then creates no session at all (**source**: `SpellChecker.java`).
  - Chrome's bridge says the same thing in a comment: "If that setting is set to "Use system language" and the system language is not on the list of supported spellcheck languages, this call will return null" (**source**: [`SpellCheckerSessionBridge.java`](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/spellcheck/browser/android/java/src/org/chromium/components/spellcheck/SpellCheckerSessionBridge.java)).
  - So on English phones, users must pick Bengali by hand in the spell checker's language list.
- Every subtype needs `android:subtypeLocale`, not only `android:languageTag`. `newSpellCheckerSession` compares languages using `getLocale()`, which reads `subtypeLocale` (**source**: `TextServicesManager.java`, `SpellCheckerSubtype.java`). `languageTag` exists from API 24.
- Picking our checker replaces English spell checking. Because only one checker is active, a user who writes mixed Bengali and English loses English underlines unless our service also checks English (**inference** from the single-checker rule).

### Which apps get coverage

| Surface | Uses the system checker? | Evidence |
| --- | --- | --- |
| `EditText` and `TextView` (most apps built with Android views) | Yes. Misspellings get `SuggestionSpan.FLAG_MISSPELLED` (red underline) whichever keyboard is in use. Exceptions: password and no-suggestions fields, and an IME that suppresses the checker. | **source**: `Editor.java`, `SpellChecker.java`, `TextView.isSuggestionsEnabled()` |
| Keyboards that set `android:suppressesSpellChecker` (API 31+) | No. "the system spell checker will be disabled while the IME has an active input session" | **official**: [InputMethodInfo](https://developer.android.com/reference/android/view/inputmethod/InputMethodInfo). Whether Gboard or Samsung Keyboard set it is **not found** (**test**). |
| Chrome for Android | Yes, through `TextServicesManager`. On by default except on low-end devices: `return !base::SysInfo::IsLowEndDevice();` | **source**: [`spellcheck_features.cc`](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/common/spellcheck_features.cc), `SpellCheckerSessionBridge.java` |
| Android System WebView | Yes. Underlines and suggestions work in WebView 149. | **tested** |
| Jetpack Compose `TextField` | Probably not. No `TextServicesManager` use in Compose foundation or ui. A Compose benchmark disables spell check on an EditText "to match Compose BasicTextField". The Google Contacts form, built with Compose, never called our service. | **source**, inferred from absence; **tested** in Contacts |
| Gboard | It has its own Bangla (Bangladesh) and Bangla (India) layouts and its own suggestions. It ships a system spell checker of its own, and on the emulator it did not suppress ours. | **tested**; **official**: [Gboard languages](https://support.google.com/gboard/answer/6380730?hl=en&co=GENIE.Platform%3DAndroid) |
| Samsung Keyboard | It has its own "Suggest text corrections" with green underlines. Samsung's pages do not mention the system spell checker. | **official** but silent: [Samsung support](https://www.samsung.com/us/support/answer/ANS10001592/) |
| WhatsApp, Messenger and other custom editors | **not found** | **test** |

### User setup

1. Install "Bangla Spell Checker" from Google Play.
2. Open the app. The first screen explains that Android lets one spell checker work at a time and has a button to open the system setting.
3. In Settings, go to **System > Keyboard > Spell checker**. This is the AOSP layout (**source**: Settings `keyboard_settings.xml`). Pixel's exact labels must be tested, and so must Samsung's, if Samsung shows the screen at all.
4. Turn on **Use spell checker**. Under **Default spell checker**, choose **Bangla Spell Checker**.
5. Accept the warning: "This spell checker may be able to collect all the text you type, including personal data like passwords and credit card numbers…" (**source**: Settings `strings.xml`). The app's own screen should say beforehand that nothing leaves the phone.
6. Tap **Language**. Choose **বাংলা** instead of **Use system language**, unless the phone's language is already Bengali.
7. Type Bengali in any app. Misspelled words get a red underline, and tapping one shows up to five suggestions.

Two notes on opening the setting from the app:

- There is no public `Settings.ACTION_*` intent for this screen. AOSP exports `Settings$SpellCheckersSettingsActivity` (`android:exported="true"`), so the app can launch it by explicit component name. Manufacturers may change or hide it, because `config_show_spellcheckers_settings` controls visibility (**source**: Settings `AndroidManifest.xml`, `config.xml`).
- Fallback: open the main Settings screen and show written steps.

Developers and testers can skip the UI with `adb shell settings put secure selected_spell_checker <package>/<service>`.

### Technical approach

- **Rust.** Build a `cdylib` crate that depends on `bengali-spell-checker` with `embedded-dictionary`. Expose a handful of JNI functions through the `jni` crate (0.22.4 on crates.io, checked 2026-12-13).
  - JNI is the documented way to call native code (**official**: [JNI tips](https://developer.android.com/ndk/guides/jni-tips)).
  - UniFFI also generates Kotlin bindings, but it needs JNA 5.12+ (**official** per project: [UniFFI Gradle](https://mozilla.github.io/uniffi-rs/latest/kotlin/gradle.html)). For five functions, hand-written JNI is smaller.
- **Targets.** `aarch64-linux-android`, `armv7-linux-androideabi` and `x86_64-linux-android` are Tier 2 Rust targets (**official**: [rustc platform support](https://doc.rust-lang.org/rustc/platform-support.html)). Play requires a 64-bit build for every 32-bit ABI shipped (**official**: [64-bit requirement](https://developer.android.com/google/play/requirements/64-bit)).
- **Building.** [`scripts/build-android-libs.sh`](../scripts/build-android-libs.sh) builds per ABI, writes the `jniLibs` layout and checks the 16 KB alignment. It needs only the NDK, not `cargo-ndk`.
- **16 KB pages.** Apps targeting API 35+ must support 16 KB page sizes. Updates that don't will be blocked from February 1, 2027. NDK r28+ aligns by default; older NDKs need `-Wl,-z,max-page-size=16384`. Verify with `check_elf_alignment.sh`, `llvm-objdump -p` and `zipalign -c -P 16` (**official**: [page sizes](https://developer.android.com/guide/practices/page-sizes)). The page does not mention Rust, so CI must check the `.so` we produce.
- **Service.** In Kotlin:
  - Override `onGetSentenceSuggestionsMultiple` so our tokenizer splits words, not the platform `WordIterator`. The default implementation splits with `WordIterator(locale)` (**source**: `SpellCheckerService.java`).
  - Return `SentenceSuggestionsInfo` with the UTF-16 offsets that `check_with` gives.
  - Report correct words too. `TextView` clears an old underline only when the word comes back as correct, and it keeps a check pending until it gets at least one result, even for text without Bengali (**tested**).
  - Keep personal words outside the engine. `SpellChecker::remove` forbids a word, so undoing an `add` would flag a word the dictionary already accepts.
  - Call `suggest_with` only for flagged words, with the requested limit. TextView asks for 5 (`SuggestionSpan.SUGGESTIONS_MAX_SIZE`).
  - Set only attributes the client lists in `getSupportedAttributes()` (**official**).
- **Load.** TextView sends text after a 400 ms pause, in chunks of up to about 350 characters (**source**: `SpellChecker.java`). Several typos in one sentence cost several suggest calls on one binder thread. Measure this on low-end phones.
- **Size.** App Bundles serve one ABI per device. Play's compressed download limits are 200 MB (warning) and 500 MB (base module) (**official**: [app bundle](https://developer.android.com/guide/app-bundle), [size limits](https://support.google.com/googleplay/android-developer/answer/9859372)). Expect each ABI's `.so` to be the same order as the 9.4 MB host binary, and about 1.2 MB of compressed dictionary. That is well inside the limits.
- **Play policy.**
  - No policy specific to spell checkers or keyboards was found in the User Data or sensitive-permissions policies (**official**, silent: [User Data](https://support.google.com/googleplay/android-developer/answer/10144311)).
  - The Data safety form does not cover data "only processed locally on the user's device" (**official**: [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)).
  - Password fields never reach a spell checker, because `isSuggestionsEnabled()` excludes password variations (**source**: `TextView.java`).
  - From August 31, 2026, new apps and updates must target API 36 (**official**: [target API](https://support.google.com/googleplay/android-developer/answer/11926878)).
  - The license is fine: GPL-3.0 has no known conflict with Play distribution. We did not research this beyond Play's policy pages.
- **API levels** (from AOSP release-tag diffs; the reference pages no longer show "Added in API level"):
  - sentence suggestions: API 16;
  - `languageTag`: API 24;
  - `RESULT_ATTR_LOOKS_LIKE_GRAMMAR_ERROR`, `RESULT_ATTR_DONT_SHOW_UI_FOR_SUGGESTIONS` and `suppressesSpellChecker`: API 31.

  A `minSdk` of 24 is reasonable.

### Effort

M.

- The service, the JNI layer, the onboarding screen, a strict-mode switch and a personal word list are small.
- Most of the time goes into device testing: Pixel, Samsung, low-end phones, Chrome and WebView.

### Risks

- **Setup is buried.** Users must find a buried setting and pick a language by hand. Samsung may not show the screen at all (**not found** in Samsung docs; a Samsung Community thread mentions setting Gboard as the "default spell checker", **third-party**).
- **Keyboards may switch us off.** Gboard or Samsung Keyboard may suppress the system checker through `suppressesSpellChecker` (**test**).
- **Mixed text loses English checking.** Users who write mixed Bengali and English lose English underlines (see [Language selection](#language-selection)).
- **Many apps won't show underlines.** Compose text fields and custom editors probably ignore the system checker.
- **Speed on cheap phones** is unknown. On the emulator, on a desktop CPU, suggestions for one typo take about 27 ms and a sentence with ten typos about 300 ms.
- **Updates cut off open text fields.** After the app is updated or force-stopped, Android does not reconnect fields that were already open. They get no checks until their screen is closed (**tested**).

### Sources

[Spelling checker framework](https://developer.android.com/develop/ui/views/touch-and-input/spell-checker-framework), [SpellCheckerService.Session](https://developer.android.com/reference/android/service/textservice/SpellCheckerService.Session), [SuggestionsInfo](https://developer.android.com/reference/android/view/textservice/SuggestionsInfo), [InputMethodInfo](https://developer.android.com/reference/android/view/inputmethod/InputMethodInfo), [frameworks/base](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/) (`TextServicesManagerService.java`, `TextServicesManager.java`, `SpellCheckerSubtype.java`, `widget/SpellChecker.java`, `widget/Editor.java`, `widget/TextView.java`, `provider/Settings.java`, `locale_config.xml`), [Settings app](https://android.googlesource.com/platform/packages/apps/Settings/+/refs/heads/main/) (`SpellCheckersSettings.java`, `keyboard_settings.xml`, `config.xml`, `AndroidManifest.xml`), [AOSP samples](https://android.googlesource.com/platform/development/+/refs/heads/main/samples/SpellChecker/), [Chromium spellcheck_features.cc](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/common/spellcheck_features.cc), [SpellCheckerSessionBridge.java](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/spellcheck/browser/android/java/src/org/chromium/components/spellcheck/SpellCheckerSessionBridge.java), [Gboard languages](https://support.google.com/gboard/answer/6380730?hl=en&co=GENIE.Platform%3DAndroid), [Samsung Keyboard corrections](https://www.samsung.com/us/support/answer/ANS10001592/), [JNI tips](https://developer.android.com/ndk/guides/jni-tips), [ABIs](https://developer.android.com/ndk/guides/abis), [64-bit](https://developer.android.com/google/play/requirements/64-bit), [16 KB pages](https://developer.android.com/guide/practices/page-sizes), [rustc platform support](https://doc.rust-lang.org/rustc/platform-support.html), [cargo-ndk](https://github.com/bbqsrc/cargo-ndk), [UniFFI](https://mozilla.github.io/uniffi-rs/latest/), [App bundles](https://developer.android.com/guide/app-bundle), [Play size limits](https://support.google.com/googleplay/android-developer/answer/9859372), [User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311), [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469), [Target API](https://support.google.com/googleplay/android-developer/answer/11926878).

## Windows

### What is possible

Windows (8 and later) has a documented framework for third-party spell checkers (**official**: [About the Spell Checking API](https://learn.microsoft.com/en-us/windows/win32/intl/about-the-spell-checker-api)).

- **Form.** A provider is a COM server that implements `ISpellCheckProviderFactory` (`get_SupportedLanguages`, `IsSupported`, `CreateSpellCheckProvider`) and `ISpellCheckProvider` (`Check`, `Suggest`, `get_LanguageTag`, options, `InitializeWordlist`).
  - `IComprehensiveSpellCheckProvider` is optional. Without it, the framework "will silently fall back to ISpellCheckProvider::Check" (**official**: [ComprehensiveCheck](https://learn.microsoft.com/en-us/windows/win32/api/spellcheck/nf-spellcheck-ispellchecker-comprehensivecheck)).
- **Registration.** Write `SOFTWARE\Classes\CLSID\<CLSID>` (with `InprocServer32`, `ThreadingModel = "Both"`) and `SOFTWARE\Microsoft\Spelling\Spellers\<Provider id>` (with `CLSID`).
  - Both can go in HKCU or HKLM: "It can be in either the HKEY_CURRENT_USER hive or the HKEY_LOCAL_MACHINE hive depending on whether it should install only for the current user or all users" (**official**, same page).
  - Microsoft's sample `.reg` files also set the DLL path and an `AppId` value (**official**: [SpellCheckerProvider sample](https://github.com/microsoft/Windows-classic-samples/tree/master/Samples/SpellCheckerProvider/cpp)).
- **Process.** The DLL does not load into the app. "It will run this code out-of-proc and under a restricted security context". RPC errors and timeouts apply (**official**, same page). Files must be readable by "ALL APPLICATION PACKAGES"; Program Files works.
  - The host is reported to be `MsSpellCheckingHost.exe` (**third-party**: an event-log catalogue). Its bitness and sandbox details are **not found** (**test**).
- **New languages.** Adding a language Windows lacks is implied but never stated. `ISpellCheckerFactory::get_SupportedLanguages` returns "the set of languages/dialects supported by any of the registered spell checkers" (**official**: [get_SupportedLanguages](https://learn.microsoft.com/en-us/windows/win32/api/spellcheck/nf-spellcheck-ispellcheckerfactory-get_supportedlanguages)). No document says a provider may introduce a new language (**test**).
- **Choosing among providers.** `CreateSpellChecker` picks "the preferred spell checker (according to user ranking)" (**official**: [CreateSpellChecker](https://learn.microsoft.com/en-us/windows/win32/api/spellcheck/nf-spellcheck-ispellcheckerfactory-createspellchecker)).
  - The sample README tells users to rank providers in the Language Control Panel. That panel was removed in Windows 10 1803 (**official**: [removed features](https://learn.microsoft.com/en-us/windows/whats-new/removed-features)). No replacement UI is documented (**not found**).
  - This matters only if Windows already has a Bengali checker. Whether it does is **not found**. The Bengali "Basic" language feature exists, but Microsoft describes it as spell checking "if available for the language" ([Language FODs](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/features-on-demand-language-fod)).
- **The tag Chrome sends.** Chrome passes a bare `bn`, not `bn-BD`.
  - Chrome maps every Windows tag onto its own browser-language list, which has generic `bn` only (**source**: [`chromium_language_matcher.cc`](https://chromium.googlesource.com/chromium/src/+/main/ui/base/l10n/chromium_language_matcher.cc) line 48).
  - Chrome then passes language plus script to `CreateSpellChecker`, which is `bn` for a provider that registers `bn-BD` (**source**: `GetTagToPassToWindowsSpellchecker` in [`spellcheck_service.cc`](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/spellchecker/spellcheck_service.cc)).
  - Microsoft says supported languages "are specific, not neutral" ("he-IL", not "he"). Whether the framework resolves `bn` to our `bn-BD` must be tested. The provider may need to accept `bn` in `IsSupported` and `CreateSpellCheckProvider`.

### Which apps get coverage

| App | Uses the Windows checker? | Evidence |
| --- | --- | --- |
| Microsoft Edge 83+ | Yes. It falls back to Hunspell when Windows lacks the language. | **official**: [Edge 83 spellcheck](https://blogs.windows.com/msedgedev/2020/05/28/improved-spellcheck-microsoft-edge-83/) |
| Google Chrome 87+ | Yes, by default. The change "Enable Windows native spell checker by default" landed at position 807906, between the M86 and M87 branch points. The flag was later removed: "always enabled in production". | **source**: [commit 2a7dd7be5e](https://chromium.googlesource.com/chromium/src/+/2a7dd7be5e60c7ccde8d16651f737f9d1e220d63), [commit 3fed1eefc3](https://chromium.googlesource.com/chromium/src/+/3fed1eefc32dd0b0aedd428af13c4a199dc863f6), [milestones](https://chromiumdash.appspot.com/fetch_milestones?mstone=87) |
| Chrome: user switch between Windows and Hunspell | None. `spellcheck.use_spelling_service` is Google's online service, not this switch. | **source**: `components/spellcheck/browser/pref_names.h` |
| Chrome: Bengali | Only through a Windows provider. Bengali is not in Chrome's Hunspell table. Chrome enables languages "not in the hard coded Hunspell languages list" when Windows supports them. | **source**: [`spellcheck_common.cc`](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/common/spellcheck_common.cc), [commit c480fea7f0](https://chromium.googlesource.com/chromium/src/+/c480fea7f03da788e9ce84946ec5b8aeb72d46a3), [`windows_spell_checker.cc`](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/browser/windows_spell_checker.cc) |
| Electron apps (Slack, VS Code, Discord…) | Not reachable. Electron's docs say Hunspell on Windows. Its source runs the Windows checker, but `setSpellCheckerLanguages` throws `Invalid language code provided` for any language outside Chromium's Hunspell table, which includes `bn`. | **official**: [Electron spellchecker](https://www.electronjs.org/docs/latest/tutorial/spellchecker). **source**: [`electron_api_session.cc`](https://github.com/electron/electron/blob/main/shell/browser/api/electron_api_session.cc) line 1661 |
| Firefox | No. It uses its own Hunspell. | **source**: [extensions/spellcheck](https://searchfox.org/mozilla-central/source/extensions/spellcheck/) |
| Word and Office | No. Office ships its own proofing tools. Bangla (Bangladesh) proofing already exists as a Language Accessory Pack. | **official**: [Office languages](https://learn.microsoft.com/en-us/microsoft-365-apps/deploy/overview-deploying-languages-microsoft-365-apps), [Language Accessory Pack](https://support.microsoft.com/en-us/office/languages/language-accessory-pack-for-microsoft-365) |
| WinUI, UWP `TextBox` and `RichEditBox`, Win32 RichEdit (`IMF_SPELLCHECKING`) | Built-in spell checking is documented, but no doc names the engine. Microsoft's sample says a registered provider "will now be used … by Windows controls and any clients of the spell checking API". | **official**: [About the API](https://learn.microsoft.com/en-us/windows/win32/intl/about-the-spell-checker-api), [EM_GETLANGOPTIONS](https://learn.microsoft.com/en-us/windows/win32/controls/em-getlangoptions), sample README. **test** |
| WPF | Yes, on Windows 8.1+. `WinRTSpellerInterop` uses `ISpellCheckerFactory`. The language comes from the text's culture or the input language. | **official**: [.NET 4.6.1 notes](https://learn.microsoft.com/en-us/dotnet/framework/whats-new/). **source**: [dotnet/wpf](https://github.com/dotnet/wpf) |
| Notepad | It has had spell check since 2024. Which engine it uses is **not found**. | **official**: [Notepad spellcheck](https://blogs.windows.com/windows-insider/2024/03/21/spellcheck-in-notepad-begins-rolling-out-to-windows-insiders/) |
| WebView2 apps, new Outlook | **not found**. Probably the same path as Edge. | **test** |

Chrome has a multilingual rule. When several spell-check languages are enabled, Chrome flags a word only if every one of them flags it ("Some languages considered this correctly spelled, so ignore this result"; **source**: `windows_spell_checker.cc` line 255). If the English checker accepts Bengali-script words, Bengali errors stay hidden while English is enabled (**test**).

The browser extension also covers Chrome and Edge on Windows. A Windows provider adds native underlines without an extension, plus the built-in Windows controls.

### User setup

1. Download `BengaliSpellChecker-Setup.exe` from the releases page, then run it. It installs for the current user and needs no administrator password.
2. If Windows asks for it, add Bangla in **Settings > Time & language > Language & region > Add a language**. Whether this step is needed for a third-party provider is untested. For the built-in checkers, WPF's notes say only installed language features are supported (**official**: [KB3088234](https://support.microsoft.com/en-us/help/3088234)).
3. In Chrome or Edge, open the language settings (`chrome://settings/languages` or `edge://settings/languages`). Add Bengali and turn on spell check for it.
4. Restart the browser. Bengali misspellings are underlined, and right-clicking one shows suggestions.

To uninstall, use **Settings > Apps > Installed apps**.

### Technical approach

- **Rust COM server.** Build a `cdylib` in Rust using windows-rs (0.101.0 on crates.io).
  - It generates `ISpellCheckProvider_Impl`, `ISpellCheckProviderFactory_Impl`, `IComprehensiveSpellCheckProvider_Impl`, `IEnumSpellingError_Impl`, `ISpellingError_Impl` and `IOptionDescription_Impl` under `windows::Win32::Globalization`, behind the `Win32_Globalization` and `Win32_System_Com` features (**source**: [windows-rs Globalization](https://github.com/microsoft/windows-rs/blob/master/crates/libs/windows/src/Windows/Win32/Globalization/mod.rs)).
  - The provider objects use `#[implement]`. We write the `DllGetClassObject` and `DllCanUnloadNow` exports ourselves, because windows-rs has no in-proc server sample (`crates/tests/libs/implement/tests/class_factory.rs` shows `IClassFactory`).
- **Engine.** It runs in-process in the spell-check host. Load `SpellChecker::embedded()` once per DLL instance. `ThreadingModel = "Both"` means calls may arrive on several threads, so the shared checker uses read-only calls, with the personal word list behind a lock. `check_with` already returns UTF-16 offsets for `ISpellingError`.
- **Packaging: MSIX won't work.** MSIX does not support in-process extensions: "in-process extensions, like shell extensions, aren't supported", and packaged COM "will not work for application extensions that rely upon directly reading the registry" (**official**: [MSIX prepare](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-prepare)). Use a per-user installer (WiX or Inno Setup) that writes the HKCU keys. The doc only promises that Program Files works; whether files under `%LocalAppData%\Programs` satisfy the "ALL APPLICATION PACKAGES" read rule must be tested.
- **Signing.** Unsigned installers get a "Strong SmartScreen block", and EV certificates no longer bypass SmartScreen ("That behavior was removed in 2024"). Azure Artifact Signing for individuals is limited to the USA and Canada. The same page says "SignPath Foundation offers free code signing for qualifying open-source projects", which is the likely route here (**official**: [code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)).
- **Architectures.** Build x64 and ARM64. Whether an x86 build is also needed is **not found**.

### Effort

M to L.

- The COM code is moderate.
- The rest is uncertain: undocumented host behaviour, the installer, signing, and hand testing on Windows 10 and 11, x64 and ARM64.

### Risks

- **New languages are unconfirmed.** No document confirms that a provider can add a language.
- **Chrome passes a bare `bn`.**
- **The multilingual rule may hide Bengali errors.**
- **There is no UI for choosing between providers.** This matters only if Microsoft ships its own Bengali checker.
- **Electron is unreachable.**
- **The extension overlaps.** The browser extension already covers the biggest audience (Chrome and Edge), which shrinks the provider's added value.

### Sources

[About the Spell Checking API](https://learn.microsoft.com/en-us/windows/win32/intl/about-the-spell-checker-api), [ISpellCheckProvider](https://learn.microsoft.com/en-us/windows/win32/api/spellcheckprovider/nn-spellcheckprovider-ispellcheckprovider), [ISpellCheckProviderFactory](https://learn.microsoft.com/en-us/windows/win32/api/spellcheckprovider/nn-spellcheckprovider-ispellcheckproviderfactory), [get_SupportedLanguages](https://learn.microsoft.com/en-us/windows/win32/api/spellcheck/nf-spellcheck-ispellcheckerfactory-get_supportedlanguages), [CreateSpellChecker](https://learn.microsoft.com/en-us/windows/win32/api/spellcheck/nf-spellcheck-ispellcheckerfactory-createspellchecker), [Microsoft provider sample](https://github.com/microsoft/Windows-classic-samples/tree/master/Samples/SpellCheckerProvider), [removed features](https://learn.microsoft.com/en-us/windows/whats-new/removed-features), [Language FODs](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/features-on-demand-language-fod), [language packs](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/available-language-packs-for-windows), [Edge 83](https://blogs.windows.com/msedgedev/2020/05/28/improved-spellcheck-microsoft-edge-83/), Chromium [`spellcheck_service.cc`](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/spellchecker/spellcheck_service.cc), [`windows_spell_checker.cc`](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/browser/windows_spell_checker.cc), [`spellcheck_common.cc`](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/common/spellcheck_common.cc), [`spellcheck.md`](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/spellcheck.md), [Electron spellchecker](https://www.electronjs.org/docs/latest/tutorial/spellchecker), [`electron_api_session.cc`](https://github.com/electron/electron/blob/main/shell/browser/api/electron_api_session.cc), [Office languages](https://learn.microsoft.com/en-us/microsoft-365-apps/deploy/overview-deploying-languages-microsoft-365-apps), [EM_GETLANGOPTIONS](https://learn.microsoft.com/en-us/windows/win32/controls/em-getlangoptions), [.NET Framework what's new](https://learn.microsoft.com/en-us/dotnet/framework/whats-new/), [KB3088234](https://support.microsoft.com/en-us/help/3088234), [MSIX prepare](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-prepare), [code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options), [windows-rs](https://github.com/microsoft/windows-rs).

## macOS

### What is possible

- **The API is current.** `NSSpellServer` (in Foundation) is how "your app … provide[s] a spell checker service to other apps running in the system". Users of apps built on `NSSpellChecker` then "will see your spelling checker as one of the available dictionaries". The class is available from macOS 10.0, with no deprecation mark (**official**: [NSSpellServer](https://developer.apple.com/documentation/foundation/nsspellserver)).
- **New languages are documented only for the Spelling panel.** `registerLanguage(_:byVendor:)` "causes it to appear in the Spelling panel's pop-up menu of spelling checkers". The language must be "the English name of a language on Apple's list" (**official**: [registerLanguage](https://developer.apple.com/documentation/foundation/nsspellserver/registerlanguage(_:byvendor:))). Whether a third-party "Bengali" appears in **System Settings > Keyboard > Text Input > Spelling** is **not found** (**test**).
- **Delegate.** The unified-checking method `spellServer(_:check:offset:types:options:orthography:wordCount:)` is called during `requestChecking(of:…)`. Without it, the separate spelling and grammar methods are used (**official**: [NSSpellServerDelegate](https://developer.apple.com/documentation/foundation/nsspellserverdelegate/spellserver(_:check:offset:types:options:orthography:wordcount:))).
- **Registration format.** Only the archived page "Creating a Spell Server" describes it, and it predates `Info.plist`. It describes a text `services` file inside a `.service` or `.app` bundle, and says the server should be "a simple program", not an AppKit application (**official**, archived: [Creating a Spell Server](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/SpellCheck/Tasks/CreatingSpellServer.html)).
  - The `Info.plist` keys used today (`NSSpellChecker`, `NSLanguages`, `NSExecutable`) appear in no Apple document (**third-party** only: old cocoa-dev mail).
- **Install and launch.** Services are found in Applications or `Library/Services` and launched on demand. An app in Applications needs a log-out and log-in before its service appears (**official**, Services in general: [Providing services](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/SysServices/Articles/providing.html), [Services overview](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/SysServices/Articles/overview.html)). Launch behaviour for spell servers specifically is **not found**.
- **Bengali today.** Apple's macOS feature list has Bangla keyboards but no Bangla autocorrection (**official**: [macOS feature availability](https://www.apple.com/macos/feature-availability/)).
  - A cheaper route already exists: Hunspell files in `~/Library/Spelling`, described in [dictionary-install.md](dictionary-install.md#macos). Apple's documentation never mentions it. An Apple engineer described it on the developer forums ([thread 694877](https://developer.apple.com/forums/thread/694877); a forum reply, not documentation).

### Which apps get coverage

| App | Uses the macOS checker? | Evidence |
| --- | --- | --- |
| Safari and WKWebView | Yes. `TextCheckerMac.mm` calls `NSSpellChecker` (`checkString:`, `guessesForWordRange:`). | **source**: [WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/mac/TextCheckerMac.mm) |
| Chrome on Mac | Yes, always, with no Hunspell. It lists languages from `availableLanguages`. One catch: suggestions are requested with `[checker language]`, the single current language. | **source**: [`spellcheck_platform_mac.mm`](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/browser/spellcheck_platform_mac.mm) lines 232–238, [`spellcheck_build_features.gni`](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/spellcheck_build_features.gni) |
| Electron apps | Yes. "on macOS it makes use of the native spellchecker APIs". The language cannot be set by the app. | **official**: [Electron spellchecker](https://www.electronjs.org/docs/latest/tutorial/spellchecker) |
| Pages and other Apple apps | Probably. Pages' help says learned words go to "the macOS dictionary used by Pages and other apps". No doc says that `NSTextView` calls `NSSpellChecker`. | **official** (partial): [Pages help](https://support.apple.com/guide/pages/check-spelling-tanf3d8c3e49/mac) |
| Firefox | No. It bundles its own Hunspell. | **source**: [`extensions/spellcheck/moz.build`](https://github.com/mozilla-firefox/firefox/blob/main/extensions/spellcheck/moz.build) |
| Word for Mac | No Bengali. "Proofing tools in Office for Mac are pre-installed. There are no additional downloads available." Bengali is not in the list. | **official**: [Office for Mac proofing](https://support.microsoft.com/en-us/office/proofing-tools-available-in-office-for-mac-e175007d-193d-4efc-afce-5e27a59f1057) |

### User setup

1. Download `Bangla Spell Checker.dmg` and drag the app into Applications.
2. Open it once, then log out and log back in.
3. Open **System Settings > Keyboard > Text Input > Edit…**. In **Spelling**, choose **Bengali (Bangla Spell Checker)** or **Automatic by Language**. Whether "Automatic by Language" sends Bengali text to our server is untested.
4. Bengali misspellings are underlined in Safari, Chrome, Mail, Notes and other apps.

### Technical approach

- **Server.** A small Swift or Objective-C helper calls `NSSpellServer.registerLanguage("Bengali", byVendor:)`, sets the delegate and calls `run()`.
- **Engine.** The Rust engine is a `staticlib` with a small C ABI (create, check with UTF-16 offsets, suggest, free), imported through a bridging header (**official**: [C functions in Swift](https://developer.apple.com/documentation/swift/using-imported-c-functions-in-swift)).
- **Universal binary.** Build `aarch64-apple-darwin` (Tier 1) and `x86_64-apple-darwin` (Tier 2), then merge them with `lipo` (**official**: [universal binaries](https://developer.apple.com/documentation/apple-silicon/building-a-universal-macos-binary), [rustc platform support](https://doc.rust-lang.org/rustc/platform-support.html)).
- **Distribution.** Developer ID plus notarization: hardened runtime, `notarytool`, `stapler` (**official**: [notarizing](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)).
  - The Mac App Store is unlikely. Guideline 2.4.5 requires sandboxing and forbids installing "code or resources in shared locations" (**official**: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)).
  - Whether an `NSSpellServer` works sandboxed is **not found**. If it registers a global Mach port, the sandbox needs a `mach-register.global-name` temporary exception (**inference**: [temporary exceptions](https://developer.apple.com/library/archive/documentation/Miscellaneous/Reference/EntitlementKeyReference/Chapters/AppSandboxTemporaryExceptionEntitlements.html)).

### Effort

M. The code is small. The undocumented registration, and testing on several macOS versions, are the cost.

### Risks

- **Registration is undocumented.** The modern format comes from old mail threads.
- **Bengali may not show in System Settings.**
- **Chrome's suggestions may be in the wrong language.** It requests them in the current language only.
- **Small audience.** Bangladesh's desktop users are mostly on Windows. We have no figures.

### Sources

[NSSpellServer](https://developer.apple.com/documentation/foundation/nsspellserver), [registerLanguage](https://developer.apple.com/documentation/foundation/nsspellserver/registerlanguage(_:byvendor:)), [run()](https://developer.apple.com/documentation/foundation/nsspellserver/run()), [NSSpellServerDelegate](https://developer.apple.com/documentation/foundation/nsspellserverdelegate), [Creating a Spell Server](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/SpellCheck/Tasks/CreatingSpellServer.html), [Providing services](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/SysServices/Articles/providing.html), [Services overview](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/SysServices/Articles/overview.html), [macOS feature availability](https://www.apple.com/macos/feature-availability/), [Mac spelling settings](https://support.apple.com/guide/mac-help/typing-suggestions-correct-mistakes-mac-mchlp2299/mac), [WebKit TextCheckerMac.mm](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/mac/TextCheckerMac.mm), [Chromium spellcheck_platform_mac.mm](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/browser/spellcheck_platform_mac.mm), [Electron spellchecker](https://www.electronjs.org/docs/latest/tutorial/spellchecker), [Firefox moz.build](https://github.com/mozilla-firefox/firefox/blob/main/extensions/spellcheck/moz.build), [Office for Mac proofing](https://support.microsoft.com/en-us/office/proofing-tools-available-in-office-for-mac-e175007d-193d-4efc-afce-5e27a59f1057), [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [notarizing](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution), [universal binaries](https://developer.apple.com/documentation/apple-silicon/building-a-universal-macos-binary).

## iOS

### What is possible

- **No spell checker can be added.** `UITextChecker` takes a language from `availableLanguages`, which is read-only. It offers `learnWord`, `ignoreWord`, `guesses` and `completions`. No API adds a language or plugs in a checker (**official**: [UITextChecker](https://developer.apple.com/documentation/uikit/uitextchecker)). No public iOS API provides a system spell checker. `NSSpellServer` is listed for macOS and Mac Catalyst only. WebKit on iOS calls `UITextChecker` (**source**: [`TextCheckerIOS.mm`](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/TextCheckerIOS.mm)).
- **Writing Tools is not a provider API.** It gives apps' text views proofreading by Apple's models (**official**: [Writing Tools](https://developer.apple.com/documentation/uikit/writing-tools)). No spell-check extension point exists in iOS 17, 18, 26 or 27 (**not found**).
- **Apple already ships Bengali typing.** Apple lists Bangla (Alphabetic, InScript, Transliteration) under Autocorrection, plus Predictive Typing and QuickPath (**official**: [iOS feature availability](https://www.apple.com/ios/feature-availability/)).
- **Custom keyboard extension.** A keyboard can show suggestions only in its own view. The documented limits are below.
  - **No inline corrections:** it "cannot select text … cannot offer inline autocorrection controls near the insertion point" (**official**: [Custom Keyboard guide](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/CustomKeyboard.html)). So it cannot underline in the host app.
  - **Places it never appears:** secure fields, phone pads, and apps that reject custom keyboards through `application(_:shouldAllowExtensionPointIdentifier:)` (same page).
  - **Memory:** limits "vary from model to model", with no number given (**official**: [Creating a custom keyboard](https://developer.apple.com/documentation/uikit/creating-a-custom-keyboard)). The often-quoted 48–70 MB is **third-party**.
  - **No Full Access needed:** without it, the keyboard can still read its own container, so a bundled dictionary works (**official**: [open access](https://developer.apple.com/documentation/uikit/configuring-open-access-for-a-custom-keyboard)). Review guideline 4.4.1 requires keyboards to work without full access.
  - **Text context:** read through `documentContextBeforeInput` and `documentContextAfterInput`. The size limit is **not found**.
- **Action extension.** It can receive selected text and return edits. On iOS it gets content "only if explicitly provided by the host app". The host must apply `returnedItems` itself (**official**: [Action extensions](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Action.html), [UIActivityViewController handler](https://developer.apple.com/documentation/uikit/uiactivityviewcontroller/completionwithitemshandler-swift.typealias)). Which apps apply them is **not found**.

### Which apps get coverage

- **Keyboard:** any app where the user switches to our keyboard. Suggestions appear in our bar only. There are no underlines.
- **Action extension:** apps that offer the share sheet for selected text. Changes return only where the host applies them. Otherwise the user copies the corrected text.

### User setup (keyboard)

1. Install the app from the App Store.
2. Open **Settings > General > Keyboard > Keyboards > Add New Keyboard…**, and choose **Bangla Spell Checker**.
3. In any app, tap the globe key to switch to it. Suggestions for the word being typed appear above the keys.

### Technical approach

- **Engine.** Rust `staticlib` for `aarch64-apple-ios` and `aarch64-apple-ios-sim`, both Tier 2, in an XCFramework. It is called through the same C ABI as on macOS.
- **Keyboard work.** A full keyboard layout (Bangla phonetic or InScript), suggestion bar, and word replacement through `UITextDocumentProxy`.
- **Licensing.** The Free Software Foundation's position is that the App Store's usage rules conflict with the GPL ([FSF, 2010](https://www.fsf.org/blogs/licensing/more-about-the-app-store-gpl-enforcement)). Our code is GPL-3.0-only, and the word list is GPL-2.0-or-later from third parties. The copyright holders of the code can add an exception for our own code, but not for the word list. Get legal advice before any App Store release, on macOS too.

### Effort

L for a keyboard, because it has to compete with Apple's and Gboard's Bangla keyboards. S to M for an action extension.

### Risks

- **Licensing.**
- **Apple's own keyboard already autocorrects Bangla.**
- **No underlines.**
- **Undocumented memory limits.**

### Sources

[UITextChecker](https://developer.apple.com/documentation/uikit/uitextchecker), [Writing Tools](https://developer.apple.com/documentation/uikit/writing-tools), [iOS feature availability](https://www.apple.com/ios/feature-availability/), [Creating a custom keyboard](https://developer.apple.com/documentation/uikit/creating-a-custom-keyboard), [Custom Keyboard guide](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/CustomKeyboard.html), [open access](https://developer.apple.com/documentation/uikit/configuring-open-access-for-a-custom-keyboard), [text interactions](https://developer.apple.com/documentation/uikit/handling-text-interactions-in-custom-keyboards), [supplementary lexicon](https://developer.apple.com/documentation/uikit/uiinputviewcontroller/requestsupplementarylexicon(completion:)), [Action extensions](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Action.html), [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [WebKit TextCheckerIOS.mm](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/TextCheckerIOS.mm), [FSF on the App Store](https://www.fsf.org/blogs/licensing/more-about-the-app-store-gpl-enforcement).

## Linux

### What is possible

The exported `bn_BD.aff` and `bn_BD.dic` already work. [dictionary-install.md](dictionary-install.md#linux) has the steps. We assessed three native routes:

- **Enchant provider: no.** Enchant 2.7.0 declared the provider API private: "No third-party providers have been available for Enchant for many years … The provider interface has changed in this release" (**source**: [Enchant NEWS](https://github.com/rrthomas/enchant/blob/main/NEWS)). `enchant-provider.h` is not installed. Providers load from one system directory only (`PKGLIBDIR-2`; **source**: [`broker.vala`](https://github.com/rrthomas/enchant/blob/main/lib/broker.vala)), so installing one needs root.
- **KDE Sonnet plugin: no.** The plugin interface is marked `\internal` and its headers are not installed (**source**: [Sonnet](https://invent.kde.org/frameworks/sonnet/-/tree/master/src)).
- **Nuspell: no gain.** It reads the same Hunspell files, faster, and Enchant already ships a Nuspell provider (**source**: [nuspell](https://github.com/nuspell/nuspell), [`enchant.ordering`](https://github.com/rrthomas/enchant/blob/main/lib/enchant.ordering)). It adds none of our engine's extras.
- **Flatpak apps would not see a native provider.** They don't see host-installed providers or dictionaries at all. Flatpak sets its own `XDG_CONFIG_HOME` (**official**: [Flatpak conventions](https://docs.flatpak.org/en/latest/conventions.html)). The Freedesktop runtime ships its own `bn_BD`, taken from the LibreOffice dictionaries repository (**source**: [freedesktop-sdk dictionaries.bst](https://gitlab.com/freedesktop-sdk/freedesktop-sdk/-/blob/master/elements/components/dictionaries.bst)).

Compared with the engine, the plain files lose three things:

- frequency-ranked suggestions;
- strict mode as a runtime switch;
- folding that ICONV substitutions cannot express.

NFC normalization survives, because Enchant's Hunspell provider runs `g_utf8_normalize(…, G_NORMALIZE_NFC)` (**source**: [`enchant_hunspell.cpp`](https://github.com/rrthomas/enchant/blob/main/providers/enchant_hunspell.cpp)). So do joiner removal and khanda-ta folding (IGNORE and ICONV in our `.aff`).

### Which apps get coverage

| Apps | Engine | Where they read dictionaries |
| --- | --- | --- |
| GNOME and GTK3 apps (gspell), GTK4 apps (libspelling) | Enchant | `~/.config/enchant/hunspell`, then `$XDG_DATA_DIRS/hunspell` (**source**: [gspell](https://gitlab.gnome.org/GNOME/gspell), [libspelling README](https://gitlab.gnome.org/GNOME/libspelling/-/blob/main/README.md), `enchant_hunspell.cpp`) |
| WebKitGTK (Epiphany and others) | Enchant | Same (**source**: [`TextCheckerEnchant.cpp`](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/text/enchant/TextCheckerEnchant.cpp)) |
| KDE apps (Sonnet) | Its own Hunspell plugin | `~/.local/share/hunspell`, `/usr/share/hunspell` (**source**: Sonnet `hunspellclient.cpp`) |
| LibreOffice | Its own Hunspell. Any engine can plug in through UNO `XSpellChecker`. | The `.oxt` extension we ship (**official**: [XSpellChecker](https://api.libreoffice.org/docs/idl/ref/interfacecom_1_1sun_1_1star_1_1linguistic2_1_1XSpellChecker.html)) |
| Firefox, Thunderbird | Their own Hunspell | `spellchecker.dictionary_path` (**source**: [`mozHunspell.cpp`](https://github.com/mozilla-firefox/firefox/blob/main/extensions/spellcheck/hunspell/glue/mozHunspell.cpp)) |
| Chrome and Chromium, Electron apps | Chromium's Hunspell. `bn` is not in its table, and Electron throws on `bn`. | Not reachable (**source**: [`spellcheck_common.cc`](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/common/spellcheck_common.cc), `electron_api_session.cc`) |

### What to do instead

Small changes to the files we already ship (S):

1. **Bengali combining marks in `WORDCHARS`: done in PR #21.**
   - Hunspell 1.7.2 (Debian, Ubuntu) and Enchant's Hunspell provider treat a character as part of a word only if it is a letter or listed in WORDCHARS. Vowel signs, virama and nukta are marks, so words were cut apart. PR #21 lists every Bengali combining mark (U+0981–U+09FE) and confirmed the fix with Ubuntu's `hunspell`; `enchant-2 -l` still needs a test (**source** reading of `enchant_hunspell.cpp`).
   - GUI apps split words with Pango or ICU, which keep marks inside words, so they were not affected (**source**: Pango `break.c`, [UAX #29](https://www.unicode.org/reports/tr29/)).
2. **Document the KDE folder** `~/.local/share/hunspell` in `dictionary-install.md`, and document the per-Flatpak folder `~/.var/app/<app-id>/config/enchant/hunspell`.
3. **Offer `bn_BD` to the LibreOffice dictionaries repository.** From there it reaches LibreOffice installs and the Freedesktop Flatpak runtime.

One larger idea was not researched: getting `bn` into Chromium's Hunspell table would reach Chrome on Linux and ChromeOS, and Electron apps on Windows and Linux. We have not looked at Chromium's process for adding a dictionary or how likely it is to be accepted.

### Effort

S for the three changes above. A native provider would be M with almost no reach, so it is not recommended.

### Sources

[Enchant](https://github.com/rrthomas/enchant) (`NEWS`, `lib/enchant-provider.h`, `lib/broker.vala`, `lib/dict.vala`, `lib/enchant.5.in.in`, `providers/`), [gspell](https://gitlab.gnome.org/GNOME/gspell), [libspelling](https://gitlab.gnome.org/GNOME/libspelling), [Sonnet](https://invent.kde.org/frameworks/sonnet), [nuspell](https://github.com/nuspell/nuspell), [Flatpak conventions](https://docs.flatpak.org/en/latest/conventions.html), [freedesktop-sdk](https://gitlab.com/freedesktop-sdk/freedesktop-sdk), [XSpellChecker](https://api.libreoffice.org/docs/idl/ref/interfacecom_1_1sun_1_1star_1_1linguistic2_1_1XSpellChecker.html), [WebKit TextCheckerEnchant.cpp](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/text/enchant/TextCheckerEnchant.cpp), [UAX #29](https://www.unicode.org/reports/tr29/).

## Browsers and Electron on every platform

The browser extension covers browsers, but where the operating system's checker reaches a browser, the work above helps there too.

| | Windows | macOS | Android | Linux |
| --- | --- | --- | --- | --- |
| Chrome | Windows checker (M87+), with Hunspell as fallback | macOS checker only | Android checker, not on low-end devices | Hunspell only, no `bn` |
| Edge | Windows checker (83+) | macOS checker (**inference** from the Chromium build flags) | — | Hunspell (**inference**) |
| Electron | `bn` rejected | macOS checker; the app cannot set the language | — | `bn` rejected |
| Firefox | Its own Hunspell | Its own Hunspell | No spell checking (GeckoView disables Hunspell) | Its own Hunspell |

Electron apps can plug in their own checker through `webFrame.setSpellCheckProvider` with `spellcheck: false` (**official**: [webFrame](https://github.com/electron/electron/blob/main/docs/api/web-frame.md)). The existing WASM package could back that. It needs each app's developers to adopt it, so it is outside this plan.

## Recommended build order

The order ranks platforms by Bengali users reached for each unit of effort. Bangladesh is mostly Android plus Windows, and Chrome and Edge on desktop are already covered by the extension.

1. **Android `SpellCheckerService`** (M).
   - It is the largest platform in Bangladesh.
   - It reaches Chrome for Android, which has no extensions, so nothing else covers it there. It also reaches every app built on Android's standard text fields.
   - It is the only platform where an app store install plus one settings change gives system-wide underlines.
2. **Windows spell-check provider** (M to L).
   - It is the second-largest audience.
   - It reaches Chrome and Edge without the extension, plus the built-in Windows text controls.
   - Do it after Android because the browser extension already covers most Windows typing, and because the key behaviour (new language, `bn` tag, multilingual rule) must be proven on a VM first. Make a one-day spike with a C++ build of Microsoft's sample, renamed to `bn-BD`, which answers most of those questions before any Rust work.
3. **Linux file fixes** (S): KDE and Flatpak docs, and upstreaming to LibreOffice dictionaries. They are cheap and can be done at any time, but reach few people.
4. **macOS `NSSpellServer`** (M). It is technically sound, but Bangladesh's Mac audience is small and registration is undocumented. The `~/Library/Spelling` route covers part of the need today.
5. **iOS** (L). Apple ships no extension point, already has Bangla autocorrection, and App Store licensing is unresolved. Revisit only for an action extension, after the licensing question is answered.

## First milestone: Android spell checker

### Goal

Ship an installable APK, not yet on Play, that registers a Bengali system spell checker. The milestone is done when:

- Bengali misspellings are underlined in an `EditText` and in Chrome for Android on an emulator;
- the first suggestion in the popup comes from our engine;
- the same build has been tried on at least one Pixel and one Samsung phone, with the results written up.

### Layout

```
crates/bengali-spell-checker-android/
  Cargo.toml          # crate-type = ["cdylib", "rlib"]; deps: bengali-spell-checker (embedded-dictionary), jni
  src/lib.rs          # plain-Rust core used by tests: shared checker, check -> UTF-16 spans, suggest
  src/jni.rs          # Java_… exports only; no logic
apps/android/
  settings.gradle.kts
  app/build.gradle.kts            # minSdk 24, targetSdk 36, abiFilters arm64-v8a, armeabi-v7a, x86_64
  app/src/main/AndroidManifest.xml
  app/src/main/res/xml/spellchecker.xml
  app/src/main/java/…/NativeChecker.kt          # external funs, System.loadLibrary
  app/src/main/java/…/BengaliSpellCheckerService.kt
  app/src/main/java/…/OnboardingActivity.kt     # explains setup, opens the system screen
  app/src/main/java/…/SettingsActivity.kt       # strict mode, personal word list (the XML's settingsActivity)
  app/src/test/…                  # JVM tests that load the host-built .so
  app/src/androidTest/…           # emulator tests
scripts/build-android-libs.sh     # cargo ndk -t arm64-v8a -t armeabi-v7a -t x86_64 -o apps/android/app/src/main/jniLibs build --release
```

The workspace already includes `crates/*`, so the new crate builds and runs clippy on the host in the existing CI job. The `jni` crate builds on Linux.

### API surface

The Rust side (in `lib.rs`, tested with `cargo test`):

- `fn shared() -> &'static RwLock<SpellChecker>`: lazily built from `SpellChecker::embedded()`.
- `fn misspelled_spans(text: &str, strict: bool) -> Vec<u32>`: flat `[start_utf16, end_utf16, …]` from `check_with`.
- `fn suggestions(word: &str, limit: usize, strict: bool) -> Vec<String>`: from `suggest_with`.
- `fn add_word(word: &str)`, `fn remove_word(word: &str)`: take the write lock.
- A compile-time assertion that `SpellChecker: Send + Sync`.

The JNI side, in `NativeChecker.kt`:

```kotlin
object NativeChecker {
    external fun misspelledSpans(text: String, strict: Boolean): IntArray
    external fun suggest(word: String, limit: Int, strict: Boolean): Array<String>
    external fun addWord(word: String)
    external fun removeWord(word: String)
}
```

The service:

- **Subtypes.** Declare `bn-BD` and `bn-IN` (`android:subtypeLocale="bn_BD"` plus `android:languageTag="bn-BD"`, and the same for India).
- **Sessions.** `onGetSentenceSuggestionsMultiple` calls `misspelledSpans` once per `TextInfo`. For each span it calls `suggest` with the client's limit and returns `SuggestionsInfo(RESULT_ATTR_LOOKS_LIKE_TYPO or RESULT_ATTR_HAS_RECOMMENDED_SUGGESTIONS, suggestions)`, using the cookie and sequence of that `TextInfo`. Correct words are omitted from the spans.
- **Personal words.** The personal word list is stored in app storage and replayed through `addWord` when the service starts.
- **Later option.** Declaring an `en` subtype, with English words accepted or checked by a bundled English Hunspell file, solves both the "auto" mode trap and the loss of English checking. It is left out of this milestone because it is a product decision: which English list to use, and under what license.

### Testing on this Linux machine and in CI

1. **Rust:** `cargo test -p bengali-spell-checker-android`. It covers span offsets on mixed Bengali, English and emoji text (UTF-16 surrogates), strict mode, add and remove, and concurrent readers.
2. **JNI boundary without an emulator:**
   - Build the same crate for `x86_64-unknown-linux-gnu`.
   - Run JUnit tests on the desktop JVM, loading `target/release/libbengali_spell_checker_android.so` with `System.load`. JNI symbol names depend only on the Kotlin package and class, so the host build exercises the real exports.
3. **Emulator tests** (`connectedAndroidTest` on an x86_64 system image, API 36 and API 24, with KVM, which this machine has):
   - In setup, run `settings put secure selected_spell_checker <pkg>/.BengaliSpellCheckerService` through `UiAutomation.executeShellCommand`. The shell user may write secure settings.
   - Set the subtype the same way, or call `TextServicesManager.newSpellCheckerSession` with `Locale("bn", "BD")`, and assert on the returned `SentenceSuggestionsInfo`.
   - Type Bengali into an `EditText`, wait past the 400 ms delay, and assert on a `SuggestionSpan` with `FLAG_MISSPELLED` over the expected range.
4. **Packaging checks** in CI:
   - `llvm-objdump -p` on each `.so` (LOAD alignment `2**14`);
   - `zipalign -c -P 16 -v 4` on the APK;
   - an APK size report.
5. **CI job:** `ubuntu-latest`. ReactiveCircus/android-emulator-runner (latest release v2.38.0 on 2026-12-13) recommends Ubuntu runners with KVM turned on through a udev rule ([README](https://github.com/ReactiveCircus/android-emulator-runner)). When writing the workflow, check that action's current README and inputs again, as for every action.

### What needs real hardware

- **Pixel with Gboard:** the default spell checker, the exact Settings path, and whether Gboard suppresses the system checker. Check with `adb shell dumpsys textservices`, `dumpsys input_method` and `settings get secure selected_spell_checker`.
- **Samsung (One UI):** whether the Spell checker screen exists, whether our explicit-component intent opens it, and how Samsung Keyboard's green underlines interact with ours.
- **A low-end phone common in Bangladesh:** suggest latency for a sentence with several typos, memory of the service process, and whether Chrome's low-end gating switches spell check off.
- **Chrome, Android System WebView, WhatsApp and Messenger** on those devices: which show our underlines.
- **An English-language phone** with a Bengali keyboard: confirm the "Use system language" behaviour and the manual language step.
