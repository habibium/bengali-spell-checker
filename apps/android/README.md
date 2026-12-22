# Bengali Spell Checker for Android

An offline Bengali spell checker for the whole phone. Android calls it whenever an app that uses the system spell checker has Bengali text in a field. The engine and the dictionary are the Rust crate in [`crates/bengali-spell-checker`](../../crates/bengali-spell-checker), called through JNI. The app has no internet permission.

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

## Test

```sh
./gradlew testDebugUnitTest          # on your computer, with a desktop build of the native library
./gradlew connectedDebugAndroidTest  # on an emulator or phone
./gradlew lintRelease
cargo test -p bengali-spell-checker-android
```

The device tests select this spell checker, open a real session through the system, and put the old settings back.

To select the spell checker without the Settings app:

```sh
adb shell settings put secure selected_spell_checker com.habibium.bnspell/.BengaliSpellCheckerService
```

If the phone is not in Bengali, also choose the language in **Settings > System > Keyboard > Spell checker**, or no app gets a spell checker.

## How it fits together

| File | What it does |
| --- | --- |
| `NativeChecker.kt` | The JNI functions. A Rust panic arrives here as a `RuntimeException`. |
| `SentenceChecker.kt` | Words and suggestions for one text, with a small cache |
| `BengaliSpellCheckerService.kt` | The service Android binds |
| `PersonalDictionary.kt` | Reads the phone's personal dictionary, so words added there are not flagged |
| `SetupState.kt` | Whether we are the selected checker and apps can reach us |
| `MainActivity.kt` | Setup steps, a field to try, and strict mode |

## Known limits

- Apps that do not use Android's own text fields, such as those built with Jetpack Compose, never call a spell checker. Google Contacts is one.
- After an update of this app, a text field that was already open gets no checks until its screen is closed. Android keeps the old connection and does not renew it.
- English words are not checked.
