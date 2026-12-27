# No music in this film: only real sounds, natural ambience and voice.
# Cuts the recordings in src/ into assets/sfx/ and writes the cue sheet (frames at 30 fps).
# Needs numpy and ffmpeg: python build.py
import json, pathlib, re, subprocess, wave
import numpy as np

HERE = pathlib.Path(__file__).parent
OUT = HERE.parent / "assets/sfx"
SR = 48000


def load(name, start=0.0, length=None):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", HERE / "src" / f"{name}.mp3", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2)[int(start * SR):].copy()
    return x[: int(length * SR)] if length else x


def shape(x, peak, fade=0.06):
    x = x * (peak / max(1e-6, abs(x).max()))
    n = min(len(x), int(fade * SR))
    x[len(x) - n:] *= np.linspace(1, 0, n)[:, None]
    return x


def save(name, x):
    with wave.open(str(OUT / f"{name}.wav"), "wb") as f:
        f.setnchannels(2), f.setsampwidth(2), f.setframerate(SR)
        f.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
    return round(len(x) / SR, 3)


OUT.mkdir(parents=True, exist_ok=True)


def loudness(x):
    """Integrated loudness in LUFS. The clip is repeated because the meter needs a few blocks."""
    raw = np.tile(x, (4, 1)).astype("<f4").tobytes()
    log = subprocess.run(["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-af", "ebur128", "-f", "null", "-"], input=raw, capture_output=True, check=True).stderr.decode()
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", log)[-1])


def bed(name, frames, rms, fade_in=0.4, fade_out=0.5):
    """Ambience looped to length with crossfades, set to an even level."""
    x, n, c = load(name), int(frames / 30 * SR), int(0.8 * SR)
    ramp = np.linspace(0, 1, c)[:, None]
    out = x.copy()
    while len(out) < n:
        out[-c:] = out[-c:] * np.sqrt(1 - ramp) + x[:c] * np.sqrt(ramp)
        out = np.concatenate([out, x[c:]])
    out = out[:n] * (rms / max(1e-6, np.sqrt((x**2).mean())))
    a, b = int(fade_in * SR), int(fade_out * SR)
    out[:a] *= np.linspace(0, 1, a)[:, None]
    out[-b:] *= np.linspace(1, 0, b)[:, None]
    return out


PARTS = {
    "stone": ("stone-hit", 0.03, None), "type": ("metal-clank", 0, None), "chalk": ("chalk-writing", 0.61, 0.5),
    "stitch": ("sewing-cloth", 0.13, 0.5), "bell": ("bicycle-bell", 0, None), "spray": ("spray-paint", 0.02, 0.45),
    "flowers": ("flower-rustle", 7.3, 0.5), "neon": ("neon", 0, 0.75), "scratch": ("chalk-writing", 2.5, 0.45),
    "click": ("mouse-click", 1.83, 0.3), "whoosh": ("soft-whoosh", 0.1, None), "bass": ("impact-bass-1", 0.03, None),
    "tick": ("click-soft", 0.04, 0.15), "air": ("air", 0.2, 0.55),
    "pop1": ("pop1", 0.06, 0.2), "pop2": ("pop2", 0, 0.2), "pop3": ("pop3", 0, 0.2),
}
length = {name: save(name, shape(load(*part), 0.7)) for name, part in PARTS.items()}
length["whoosh-back"] = save("whoosh-back", shape(load("soft-whoosh", 0.1, 0.65)[::-1], 0.7))
BEDS = [  # start frame, length in frames, recording, level
    (0, 108, "courtyard", 0.035), (92, 106, "street", 0.035), (184, 1002, "room", 0.012), (1170, 170, "courtyard", 0.035),
]
beds = [{"f": f, "n": f"{n}-{i + 1}", "v": 1, "d": save(f"{n}-{i + 1}", bed(n, d, rms))} for i, (f, d, n, rms) in enumerate(BEDS)]
CUES = [
    (1, "stone", 0.9), (41, "stone", 0.55), (81, "stone", 0.7),
    (101, "type", 0.75), (116, "chalk", 0.8), (131, "stitch", 0.7), (146, "bell", 0.5), (161, "spray", 0.6), (171, "flowers", 0.6), (180, "neon", 0.55),
    (186, "air", 0.6), (223, "scratch", 0.6), (281, "click", 0.7), (321, "click", 0.7), (344, "air", 0.6),
    (389, "tick", 0.6), (409, "tick", 0.6), (454, "air", 0.7), (480, "bass", 0.32),
    *[(591 + 27 * n, "whoosh-back" if n % 2 else "whoosh", 0.22) for n in range(6)],
    (796, "air", 0.6), (797, "tick", 0.7), (838, "air", 0.6),
    (851, "pop1", 0.38), (854, "pop2", 0.38), (857, "pop3", 0.38), (868, "click", 0.5), (902, "click", 0.5), (924, "pop1", 0.3),
    *[(980 + round(20 / 3 * n), f"pop{n % 3 + 1}", 0.38) for n in range(6)], (1078, "air", 0.7), *[(1098 + round(20 / 3 * n), f"pop{n % 3 + 1}", 0.38) for n in range(4)],
    (1181, "stone", 0.9), (1182, "bass", 0.3),
]
# The Bengali voiceover: film frame, then where the phrase sits in its recording (seconds).
VOICE = [
    (12, 0.08, 1.42), (101, 2.62, 3.24), (144, 3.32, 4.14), (163, 4.28, 4.98), (178, 5.14, 6.12),
    (216, 7.04, 9.02), (299, 9.90, 11.04), (357, 0.10, 1.34, "voice-bn-3"), (466, 14.10, 16.48),
    (593, 17.08, 19.06), (672, 19.56, 22.06), (753, 0.24, 1.72, "voice-bn-2"), (800, 2.06, 3.06, "voice-bn-2"), (850, 4.12, 5.16, "voice-bn-2"), (888, 6.36, 7.40, "voice-bn-2"),
    (981, 22.88, 26.10), (1089, 26.80, 29.70),
    (1196, 30.24, 31.74), (1260, 32.06, 34.12),
]
FILM = 1340
takes = {name: load(name) for name in ("voice-bn", "voice-bn-2", "voice-bn-3")}
voice = np.zeros((int(FILM / 30 * SR), 2), np.float32)
for frame, a, b, *take in VOICE:
    x, n = takes[take[0] if take else "voice-bn"][int(a * SR):int(b * SR)].copy(), int(0.03 * SR)
    x *= 10 ** ((-19 - loudness(x)) / 20)  # every line equally loud
    x[:n] *= np.linspace(0, 1, n)[:, None]
    x[-n:] *= np.linspace(1, 0, n)[:, None]
    at = int(frame / 30 * SR)
    voice[at:at + len(x)] += x
save("voice-raw", voice)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", OUT / "voice-raw.wav", "-af",
    "highpass=f=70,acompressor=threshold=-22dB:ratio=2.5:attack=8:release=160:makeup=2.2,alimiter=limit=0.8:level=false,aresample=48000",
    OUT / "voice-bn.wav"], check=True)
(OUT / "voice-raw.wav").unlink()
save("voice-none", np.zeros_like(voice))
effects = [{"f": f, "n": n, "v": v, "d": length[n]} for f, n, v in CUES]
(OUT / "cues.json").write_text(json.dumps({"beds": beds, "effects": effects}, indent=0))
