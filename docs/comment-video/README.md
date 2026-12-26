# The matrimony post

A 51-second vertical film (1080×1920) for Facebook and Reels, in Bengali. A man posts "পাএি চাই" in a marriage group, and the comments do the rest. Built with [HyperFrames](https://hyperframes.heygen.com). No music: only a voice, real sounds and room air.

```sh
python sound/build.py   # needs numpy and ffmpeg
python build.py         # writes compositions/ and index.html
npx hyperframes render -o renders/mokbul.mp4
```

Edit scenes in `build.py`, not in `compositions/`. `VOICE` in `sound/build.py` says which phrase of `sound/voice.mp3` plays at which frame.

- The group, the people and the comments are made up. The layout is a generic social feed, with no Facebook name or logo.
- Every correction on screen is what the checker really suggests in strict mode. `the_right_fix_comes_first_for_everyday_typos` in `crates/bengali-spell-checker/tests/dictionary.rs` holds the main ones.
- The bar chart is "Word forms" and the claim under it is "Typos nobody tuned for", both in `BENCHMARKS.md`.

Credit to post with the video: `Voice and sounds: elevenlabs.io`. The other sounds are CC0 (see `../launch-video/README.md`).
