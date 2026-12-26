# No music: only the voice, real sounds and room air. Cuts the takes and writes assets/sfx/cues.json (frames at 30 fps).
# Needs numpy and ffmpeg. The recordings are shared with ../launch-video/sound/src.
import json, pathlib, re, subprocess, wave
import numpy as np

HERE = pathlib.Path(__file__).parent
SHARED = HERE.parent.parent / "launch-video/sound/src"
OUT = HERE.parent / "assets/sfx"
SR = 48000
OUT.mkdir(parents=True, exist_ok=True)


def load(path, start=0.0, length=None):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2)[int(start * SR):].copy()
    return x[: int(length * SR)] if length else x


def shape(x, peak=0.7, fade=0.06):
    x = x * (peak / max(1e-6, abs(x).max()))
    n = min(len(x), int(fade * SR))
    x[len(x) - n:] *= np.linspace(1, 0, n)[:, None]
    return x


def save(name, x):
    with wave.open(str(OUT / f"{name}.wav"), "wb") as f:
        f.setnchannels(2), f.setsampwidth(2), f.setframerate(SR)
        f.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
    return round(len(x) / SR, 3)


def loudness(x):
    """Integrated loudness in LUFS. The clip is repeated because the meter needs a few blocks."""
    log = subprocess.run(["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-af", "ebur128", "-f", "null", "-"], input=np.tile(x, (4, 1)).astype("<f4").tobytes(), capture_output=True, check=True).stderr.decode()
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", log)[-1])


FILM = 1545
# Film frame, then where the phrase sits in voice.mp3 (seconds).
VOICE = [
    (8, 0.08, 1.96), (68, 2.28, 2.94), (95, 3.30, 4.62),
    (146, 6.24, 7.72), (200, 8.10, 9.02), (283, 10.14, 13.38),
    (390, 14.55, 15.48), (424, 15.84, 16.84),
    (484, 17.98, 19.22), (525, 19.44, 20.66), (562, 21.66, 23.32), (615, 23.64, 24.92),
    (664, 26.12, 27.00), (698, 27.36, 28.78),
    (754, 29.72, 30.96), (808, 31.92, 33.28),
    (868, 34.26, 36.30), (931, 36.44, 39.10),
    (1026, 39.90, 41.16), (1066, 41.30, 42.22),
    (1104, 43.02, 45.14), (1171, 45.36, 46.30), (1203, 46.46, 48.18),
    (1269, 48.98, 50.62), (1324, 50.84, 51.82),
    (1370, 52.52, 53.76), (1414, 54.22, 55.04), (1444, 55.22, 56.18),
]
raw = load(HERE / "voice.mp3")
voice = np.zeros((int(FILM / 30 * SR), 2), np.float32)
for frame, a, b in VOICE:
    x, n, at = raw[int(a * SR):int(b * SR)].copy(), int(0.02 * SR), int(frame / 30 * SR)
    x *= 10 ** ((-19 - loudness(x)) / 20)  # every phrase equally loud
    x[:n] *= np.linspace(0, 1, n)[:, None]
    x[-n:] *= np.linspace(1, 0, n)[:, None]
    voice[at:at + len(x)] += x
save("voice-raw", voice)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", OUT / "voice-raw.wav", "-af", "highpass=f=70,acompressor=threshold=-22dB:ratio=2.5:attack=8:release=160:makeup=2.4,alimiter=limit=0.84:level=false,aresample=48000", OUT / "voice.wav"], check=True)
(OUT / "voice-raw.wav").unlink()

PARTS = {
    "click": ("mouse-click", 1.83, 0.3), "tick": ("click-soft", 0.04, 0.15), "air": ("air", 0.2, 0.55), "scratch": ("chalk-writing", 2.5, 0.3),
    "pop1": ("pop1", 0.06, 0.2), "pop2": ("pop2", 0, 0.2), "pop3": ("pop3", 0, 0.2), "bass": ("impact-bass-1", 0.03, None),
    "thud": ("stone-hit", 0.03, None), "rustle": ("flower-rustle", 7.3, 0.5),
}
length = {name: save(name, shape(load(SHARED / f"{f}.mp3", a, d))) for name, (f, a, d) in PARTS.items()}
length["rewind"] = save("rewind", shape(load(SHARED / "chalk-writing.mp3", 0.6, 0.62)[::-1]))
room = load(SHARED / "room.mp3")
ramp = np.sqrt(np.linspace(0, 1, SR))[:, None]
bed = room.copy()
while len(bed) < len(voice):
    bed[-SR:] = bed[-SR:] * ramp[::-1] + room[:SR] * ramp
    bed = np.concatenate([bed, room[SR:]])
bed = bed[:len(voice)] * (0.012 / np.sqrt((room**2).mean()))
beds = [{"f": 0, "n": "voice", "v": 1, "d": round(len(voice) / SR, 3)}, {"f": 0, "n": "room", "v": 1, "d": save("room", bed)}]
CUES = [
    (0, "pop1", 0.4), (58, "air", 0.45), (87, "air", 0.6), (130, "air", 0.5),
    (145, "pop1", 0.5), (179, "pop2", 0.5), (209, "pop3", 0.5), (227, "pop1", 0.5),
    (266, "rewind", 0.6), (281, "air", 0.5), (318, "scratch", 0.4), (338, "scratch", 0.4),
    (375, "pop2", 0.35), (397, "click", 0.7), (401, "pop3", 0.35), (414, "click", 0.7), (435, "click", 0.7), (438, "air", 0.5), (451, "pop1", 0.5),
    (482, "air", 0.5), (499, "click", 0.6), (510, "click", 0.6), (527, "air", 0.5), (540, "click", 0.6), (547, "click", 0.6), (557, "air", 0.5), (577, "click", 0.6), (591, "pop2", 0.4), (617, "pop3", 0.4),
    (655, "air", 0.4), (692, "rustle", 0.5), (712, "thud", 0.4), (720, "pop1", 0.4),
    *[(751 + 14 * n, "tick", 0.55) for n in range(8)],
    (863, "air", 0.7), (877, "bass", 0.28), (960, "bass", 0.2), (1023, "air", 0.4), (1062, "air", 0.7), (1065, "tick", 0.6),
    (1099, "pop1", 0.35), (1102, "pop2", 0.35), (1105, "pop3", 0.35), (1180, "click", 0.5), (1216, "click", 0.5),
    *[(1271 + 5 * n, f"pop{n % 3 + 1}", 0.35) for n in range(4)], (1363, "pop2", 0.4), (1480, "air", 0.5), (1485, "pop1", 0.55), (1509, "pop3", 0.55),
]
(OUT / "cues.json").write_text(json.dumps({"beds": beds, "effects": [{"f": f, "n": n, "v": v, "d": length[n]} for f, n, v in CUES]}, indent=0))
