"""Write out/music.wav, an original track on the beat grid of video.html. Needs numpy."""

import pathlib
import wave

import numpy as np

RATE = 44100
LENGTH = 28.5
BEAT = 0.5
rng = np.random.default_rng(7)
left = np.zeros(int(RATE * (LENGTH + 1)))
right = np.zeros_like(left)


def add(sound, start, gain=1.0, pan=0.0):
    i = int(start * RATE)
    sound = sound[: len(left) - i] * gain
    left[i : i + len(sound)] += sound * (1 - max(0, pan))
    right[i : i + len(sound)] += sound * (1 + min(0, pan))


def seconds(length):
    return np.arange(int(RATE * length)) / RATE


def kick():
    t = seconds(0.35)
    return np.sin(2 * np.pi * (48 * t + 9 * (1 - np.exp(-t * 32)))) * np.exp(-t * 11)


def hat(length=0.05):
    t = seconds(length)
    return np.diff(rng.standard_normal(len(t) + 1)) * np.exp(-t * 90) * 0.5


def clap():
    t = seconds(0.2)
    return np.convolve(rng.standard_normal(len(t)), np.ones(5) / 5, "same") * np.exp(-t * 26)


def pluck(freq, length=0.6):
    t = seconds(length)
    tone = sum(np.sin(2 * np.pi * freq * k * t) * np.exp(-t * (5 + 4 * k)) / k for k in (1, 2, 3, 4))
    return tone * np.minimum(1, t * 400)


def bass(freq, length=0.45):
    t = seconds(length)
    return np.tanh(1.8 * np.sin(2 * np.pi * freq * t)) * np.minimum(1, t * 200) * np.exp(-t * 3.2)


def pad(freqs, length):
    t = seconds(length)
    tone = sum(np.sin(2 * np.pi * f * d * t + f) for f in freqs for d in (0.997, 1.003)) / len(freqs)
    return tone * np.minimum(1, t * 3) * np.minimum(1, (length - t) * 3)


def riser(length):
    t = seconds(length)
    noise = np.diff(rng.standard_normal(len(t) + 1))
    return noise * (t / length) ** 3 * 0.5


def note(n):
    return 440 * 2 ** ((n - 69) / 12)


# A minor pentatonic over Am, F, C, G; two seconds a chord.
CHORDS = [(57, 60, 64), (53, 57, 60), (48, 52, 55), (55, 59, 62)]
SCALE = [69, 72, 74, 76, 79, 81, 84]

# Hook: a held question, a low hit when the underline lands, a bright chord on the fix.
add(pad([note(45), note(52), note(57)], 2.6), 0, 0.10)
for i in range(3):
    add(pluck(note(69 + (0, 3, 7)[i])), i * BEAT, 0.16, (-0.3, 0, 0.3)[i])
add(kick(), 1.5, 0.9)
add(bass(note(33), 0.8), 1.5, 0.35)
for i, n in enumerate((72, 76, 79, 84)):
    add(pluck(note(n), 1.2), 2.5 + i * 0.04, 0.22, (-0.4, 0.4)[i % 2])
add(kick(), 2.5, 0.9)
add(riser(1.0), 3.0, 0.16)

# The groove starts with the quick fixes at 4 s and stops on the end card.
for step in range(int((24 - 4) / BEAT)):
    start = 4 + step * BEAT
    chord = CHORDS[int((start - 4) // 2) % 4]
    add(kick(), start, 0.85)
    if step % 2:
        add(clap(), start, 0.28)
    add(hat(), start + BEAT / 2, 0.22, 0.25)
    add(hat(), start + BEAT / 4, 0.09, -0.25)
    for half in (0, 0.25):
        add(bass(note(chord[0] - 12)), start + half, 0.26)
    for k in range(4):
        add(pluck(note(chord[(step * 4 + k) % 3] + 12 + 12 * (k == 3)), 0.35), start + k * BEAT / 4, 0.10, (-0.5, 0.5)[k % 2])
    if step % 4 == 0:
        add(pad([note(n) for n in chord], 2.0), start, 0.07)
# Each quick fix turns green 0.35 s after its word appears.
for i in range(4):
    add(pluck(note(SCALE[i + 1] + 12), 0.4), 4 + i * 0.75 + 0.35, 0.26)
# Word walls tick as the chips appear.
for wall in (15, 18):
    for i in range(20):
        add(pluck(note(SCALE[i % 7] + 12), 0.15), wall + 0.2 + i * 0.075, 0.08, rng.uniform(-0.6, 0.6))
add(riser(1.0), 10.0, 0.14)
add(riser(1.0), 23.0, 0.16)

# End card.
add(kick(), 24, 1.0)
for i, n in enumerate((57, 64, 69, 72, 76, 81)):
    add(pluck(note(n), 3.5), 24 + i * 0.05, 0.22, (-0.4, 0.4)[i % 2])
add(pad([note(45), note(57), note(60), note(64)], 4.4), 24, 0.13)

mix = np.stack([left, right], 1)[: int(RATE * LENGTH)]
echo = np.zeros_like(mix)
for delay, gain in ((0.375, 0.16), (0.75, 0.07)):
    d = int(delay * RATE)
    echo[d:] += mix[:-d, ::-1] * gain
mix = np.tanh((mix + echo) * 1.1)
mix *= np.minimum(1, (LENGTH - np.arange(len(mix)) / RATE) / 1.2)[:, None]
mix *= 0.89 / np.abs(mix).max()
path = pathlib.Path(__file__).parent / "out/music.wav"
path.parent.mkdir(exist_ok=True)
with wave.open(str(path), "wb") as f:
    f.setnchannels(2)
    f.setsampwidth(2)
    f.setframerate(RATE)
    f.writeframes((mix * 32767).astype("<i2").tobytes())
print(path)
