# Cuts the recordings in src/ into assets/sfx/ and writes the cue sheet (frames at 30 fps).
# Needs numpy and ffmpeg: python build.py
import json, pathlib, subprocess, wave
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

# The loop is four bars at 90 bpm (320 frames) and its first stroke is 0.34 s in. It enters with the first cut.
bar4 = load("tabla90", 0.335, 320 / 30)
tabla = np.concatenate([bar4] * 3)
tabla[: int(100 / 30 * SR)] = 0
tail = int(922 / 30 * SR)
tabla[tail:] *= np.exp(-np.linspace(0, 9, len(tabla) - tail))[:, None]
save("tabla", tabla * (0.6 / abs(tabla).max()))

PARTS = {
    "stone": ("stone-hit", 0.03, None), "type": ("metal-clank", 0, None), "chalk": ("chalk-writing", 0.61, 0.5),
    "stitch": ("sewing-cloth", 0.13, 0.5), "bell": ("bicycle-bell", 0, None), "spray": ("spray-paint", 0.02, 0.45),
    "flowers": ("flower-rustle", 7.3, 0.5), "scratch": ("chalk-writing", 2.5, 0.45), "click": ("mouse-click", 1.83, 0.3),
    "whoosh": ("soft-whoosh", 0.1, None), "bass": ("impact-bass-1", 0.03, None), "tick": ("click-soft", 0.04, 0.15),
}
length = {name: save(name, shape(load(*part), 0.7)) for name, part in PARTS.items()}
CUES = [
    (1, "stone", 0.9), (41, "stone", 0.55), (81, "stone", 0.7),
    (101, "type", 0.75), (116, "chalk", 0.8), (131, "stitch", 0.7), (146, "bell", 0.55), (161, "spray", 0.6), (171, "flowers", 0.6),
    (184, "whoosh", 0.6), (223, "scratch", 0.6), (281, "click", 0.7), (321, "click", 0.7), (344, "whoosh", 0.45),
    (389, "tick", 0.6), (409, "tick", 0.6), (454, "whoosh", 0.6), (480, "bass", 0.8),
    *[(691 + 5 * n, "tick", 0.45) for n in range(6)], (764, "whoosh", 0.5), *[(779 + 5 * n, "tick", 0.45) for n in range(4)],
    (841, "stone", 0.9), (842, "bass", 0.7),
]
(OUT / "cues.json").write_text(json.dumps([{"f": f, "n": n, "v": v, "d": length[n]} for f, n, v in CUES], indent=0))
