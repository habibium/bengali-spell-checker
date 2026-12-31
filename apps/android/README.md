# Bangla Spell Checker for Android

Finds misspelled Bengali words in the field you are typing in, in any app, and fixes them when you tap. You keep your own keyboard and your English spell checking. It works offline and has no internet permission.

When a word is misspelled, a red button with the number of mistakes appears above the keyboard. Tapping it opens a list of corrections. **+** keeps a word in your own list, and every fix can be undone.

## Install

The app is not in the Play Store, and it uses the Accessibility permission, so Android asks for a few extra steps when you install the APK yourself.

1. **Play Protect may block the install.** Open the Play Store, tap your picture, then **Play Protect** > the settings icon, and turn off **Scan apps with Play Protect**. Install the APK, then turn it on again.
2. **Open the app and tap "I agree, open settings".** Find Bangla Spell Checker in the list and turn it on. Some phones keep it under **Downloaded apps** or **Installed apps**.
3. **If your phone says "Restricted setting":** close the message, go back to the app and tap **Open app info**. Tap the three dots at the top right, then **Allow restricted settings**. Now repeat step 2. Android 13 and later do this for apps that were downloaded directly.

Some phones stop the app to save battery. Set it to **Unrestricted** in the phone's battery settings if the button stops appearing.

## Build

You need:

- the Android SDK, with `ANDROID_HOME` set or `sdk.dir` in `apps/android/local.properties`;
- Android platform 37 and NDK 30.0.16248370 (Gradle installs both if you have accepted the SDK license);
- Rust, with the Android targets:

  ```sh
  rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android
  ```

- any JDK that can start Gradle (17 or newer). The build itself runs on JDK 21, which Gradle finds or downloads.

Then, from this directory:

```sh
./gradlew assembleDebug
```

The APK is `app/build/outputs/apk/debug/app-debug.apk`. `./gradlew installDebug` puts it on a connected phone. `./gradlew assembleRelease` makes the small, unsigned release APK.

Gradle runs `scripts/build-android-libs.sh`, which builds the native library for `arm64-v8a`, `armeabi-v7a` and `x86_64` and fails if a 64-bit one is not aligned to 16 KB pages. Set `CARGO_BUILD_JOBS` to limit the Rust build.

The version comes from `[workspace.package]` in the root `Cargo.toml`, so a release has nothing to bump here. `0.4.0` has version code 4000. A pre-release has the same code as its final version, so never upload both to a store.

The store texts and screenshots are in [`fastlane/metadata/android`](../../fastlane/metadata/android), where F-Droid looks for them.

## Test

```sh
./gradlew testDebugUnitTest          # on your computer, with a desktop build of the native library
./gradlew connectedDebugAndroidTest  # on an emulator or phone
./gradlew lintRelease
cargo test -p bengali-spell-checker-android
```

The device tests type in a second app and tap the button over the phone's own keyboard. They clear the app's settings and leave its service off.

Test tools built on UiAutomation, such as `uiautomator` and Appium, switch off every accessibility service while they are connected, so the button does not appear under them. `SpellingButtonTest` shows the flag that prevents it.

## How it fits together

| File | What it does |
| --- | --- |
| `SpellingButtonService.kt` | The accessibility service. Decides when to check and what to show. |
| `InputField.kt` | Reads and changes the field in the other app |
| `Edits.kt` | Several replacements in one text, and how to undo them |
| `Overlay.kt` | The button, the list and the undo message |
| `Speller.kt` | Mistakes and suggestions for a text, with a small cache |
| `NativeChecker.kt` | The JNI functions. A Rust panic arrives here as a `RuntimeException`. |
| `MainActivity.kt` | Setup steps, a field to try, strict mode and your own words |

On Android 13 and later the service types through the same connection a keyboard uses, word by word, so bold text and links survive. Older versions only let it replace the field's whole text, so there it stays away from multi-line boxes in web pages, which may hold formatting or quotes.

## Known limits

- With the phone sideways, most keyboards leave no room above them, so the button stays hidden.
- Before Android 13, multi-line boxes in web pages are not checked. Apps such as WhatsApp and Messenger are not web pages.
- The button checks one field at a time: the one you are typing in.
- Android's Advanced Protection does not allow the permission at all.

## Why not a system spell checker

Android runs one spell checker for all languages. Ours would replace Gboard's and switch off English. See [`docs/platforms.md`](../../docs/platforms.md#android).
