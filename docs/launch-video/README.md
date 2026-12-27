# Launch film

A [HyperFrames](https://hyperframes.heygen.com) project. `SPEC.md` is the shot list. Rendered clips, sounds and videos are not in git.

```sh
# 1. Material shots, about 90 minutes on 12 cores. Needs Python 3.13 with bpy, uharfbuzz, fonttools, skia-pathops, shapely, brotli.
cd blender
python get.py                  # CC0 textures from Poly Haven
python outline.py              # the word's outlines, from ../assets/fonts/Kalpurush.woff2
python scenes.py film && ./clips.sh
# 2. Sounds. Needs numpy and ffmpeg.
python ../sound/build.py
# 3. The film
cd .. && npx hyperframes render -o renders/launch-en.mp4
npx hyperframes render --variables '{"lang":"bn","voice":"assets/sfx/voice-bn.wav"}' -o renders/launch-bn.mp4
```

The Bengali voice is `sound/src/voice-bn.mp3`, `voice-bn-2.mp3` and `voice-bn-3.mp3` (ElevenLabs, voice Hamim). `VOICE` in `sound/build.py` says which phrase plays at which frame. To give the English film a voice, add a recording the same way.

## Credits

Post this line with the video, two of the sounds need it:

> Sounds: "Metal Clank 1" by JustInvoke and "Bicycle bell 2.wav" by KeyKrusher (freesound.org), CC BY 4.0. Voice and ambience: elevenlabs.io

Everything else from Freesound is CC0: CamoMano, mrrap4food, Rudmer_Rotteveel, cbakos, lolamadeus, Masgame and ludvique. So are the textures from [Poly Haven](https://polyhaven.com). The neon, courtyard, street, room, air and pop sounds were made with ElevenLabs (elevenlabs.io), whose free plan asks for that credit too. `impact-bass-1` and `click-soft` come with HyperFrames. Kalpurush, Tiro Bangla and Anek Bangla are under the SIL Open Font License. Product icons belong to their owners.
