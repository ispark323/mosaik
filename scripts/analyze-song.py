#!/usr/bin/env python3
"""Read a song and write what the score player draws: beat grid, notes, spectrum, level.

    python3 scripts/analyze-song.py public/music/song.mp3 public/music/song.score.json

Needs ffmpeg, numpy and scipy. Notes are estimated from the mix, so treat them as a sketch of the
harmony, not a transcription. Assumes one steady tempo and 4/4.
"""
import json
import subprocess
import sys

import numpy as np
from scipy.ndimage import maximum_filter1d, median_filter

SR = 22050
HOP = 441  # 50 frames a second
FPS = SR // HOP
LOW, HIGH = 36, 88  # C2 to E6
LAG = 7  # frames
BANDS, BAND_FPS = 48, 12.5
DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"


def digits(values):
    return "".join(DIGITS[int(round(v * 35))] for v in np.clip(values, 0, 1).ravel())


def stft(x, size):
    padded = np.pad(x, (size // 2, size))
    frames = np.lib.stride_tricks.sliding_window_view(padded, size)[::HOP][: len(x) // HOP]
    window = np.hanning(size).astype("f4")
    out = np.empty((len(frames), size // 2 + 1), "f4")
    for i in range(0, len(frames), 512):
        out[i : i + 512] = np.abs(np.fft.rfft(frames[i : i + 512] * window, axis=1))
    return out / size, np.fft.rfftfreq(size, 1 / SR)


def main(source, target):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", source, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        stdout=subprocess.PIPE, check=True,
    ).stdout
    x = np.frombuffer(raw, "<f4")
    seconds = len(x) / SR

    # Beat: a steady tempo shows as a sharp line in the spectrum of the onset curve.
    fast, freq = stft(x, 1024)
    logs = np.log1p(2000 * fast)
    rise = np.maximum(np.diff(logs, axis=0, prepend=logs[:1]), 0)
    onset = rise.sum(1)
    onset = onset - np.convolve(onset, np.ones(FPS) / FPS, "same")
    line = np.abs(np.fft.rfft(onset * np.hanning(len(onset)), 2**19))
    rate = np.fft.rfftfreq(2**19, 1 / FPS) * 60
    tempos = np.arange(70, 160, 0.02)
    bpm = float(tempos[np.argmax(sum(np.interp(tempos * k, rate, line) for k in (1, 2, 4)))])
    if abs(bpm - round(bpm)) < 0.06:
        bpm = float(round(bpm))
    beat = 60 / bpm
    frames = np.arange(len(onset)) / FPS
    at = lambda curve, times: np.interp(times, frames, curve)
    shifts = np.arange(0, beat, 0.005)
    grid = np.arange(int(seconds / beat) - 1) * beat
    kick = rise[:, freq < 160].sum(1)
    offset = float(shifts[np.argmax([at(onset, grid + s).mean() + at(kick, grid + s).mean() for s in shifts])])

    # Pitch: energy at each note and its harmonics, less what neighbours and lower octaves explain.
    fine, ffreq = stft(x, 8192)
    midi = np.arange(LOW - 12, HIGH + 25)
    hz = 440 * 2 ** ((midi - 69) / 12)
    tone = np.empty((len(fine), len(midi)), "f4")
    for j, h in enumerate(hz):
        near = (ffreq > h * 2 ** (-0.4 / 12)) & (ffreq < h * 2 ** (0.4 / 12))
        tone[:, j] = fine[:, near].max(1) if near.any() else 0
    tone = np.log1p(3000 * tone)
    tone = np.maximum(tone - median_filter(tone, (1, 13)), 0)
    index = lambda m: m - (LOW - 12)
    pitches = np.arange(LOW, HIGH)
    sal = np.zeros((len(tone), len(pitches)), "f4")
    for j, m in enumerate(pitches):
        own = tone[:, index(m)]
        up = [tone[:, index(m + s)] for s in (12, 19, 24) if index(m + s) < tone.shape[1]]
        below = tone[:, index(m - 12)]
        sal[:, j] = own * (1 + 0.35 * sum(up) / (len(up) * (tone.max() / 2))) - 0.35 * below
    sal = np.maximum(sal, 0)

    # Bar line: chords tend to change on it.
    step = beat / 4
    steps = int((seconds - offset) / step)
    slot = lambda k: slice(int((offset + k * step) * FPS), max(int((offset + (k + 1) * step) * FPS), 1))
    # The long window hears a note late, so look a little ahead.
    ahead = np.concatenate([sal[LAG:], np.repeat(sal[-1:], LAG, 0)])
    cells = np.stack([ahead[slot(k)].mean(0) for k in range(steps)])
    hits = np.array([onset[max(int((offset + k * step) * FPS) - 2, 0) :][:5].max() for k in range(steps)])
    bass = np.array([kick[max(int((offset + k * step) * FPS) - 2, 0) :][:5].max() for k in range(steps)])
    chroma = np.stack([cells[:, (pitches % 12) == c].sum(1) for c in range(12)], 1)
    beats = chroma[: steps // 4 * 4].reshape(-1, 4, 12).sum(1)
    beats /= np.linalg.norm(beats, axis=1, keepdims=True) + 1e-9
    change = 1 - (beats[1:] * beats[:-1]).sum(1)
    score = [change[(b - 1) % 4 :: 4].mean() / change.std() for b in range(4)]
    first = int(np.argmax(score))
    offset += first * beat
    cells, hits, bass = cells[first * 4 :], hits[first * 4 :], bass[first * 4 :]
    steps = len(cells)

    # Notes: the few strongest pitches of each sixteenth, joined while they last.
    peak = cells == maximum_filter1d(cells, 3, axis=1)
    floor = np.percentile(cells[cells > 0], 80)
    keep = np.zeros_like(cells, bool)
    for k in range(steps):
        order = np.argsort(-cells[k] * peak[k])[:5]
        keep[k, order] = (cells[k, order] > max(floor, 0.42 * cells[k].max())) & peak[k, order]
    notes = []
    for j, m in enumerate(pitches):
        k = 0
        while k < steps:
            if not keep[k, j]:
                k += 1
                continue
            end = k + 1
            while end < steps and end - k < 16 and (keep[end, j] or (end + 1 < steps and keep[end + 1, j])):
                if cells[end, j] > 1.5 * cells[end - 1, j]:
                    break  # struck again
                end += 1
            strength = cells[k:end, j].max()
            if end - k > 1 or strength > floor * 1.4:
                notes.append((k, end - k, int(m), strength))
            k = end
    top = np.percentile([n[3] for n in notes], 95)
    notes = [[k, d, m, int(min(s / top, 1) * 9)] for k, d, m, s in sorted(notes)]

    # Spectrum, level and hits.
    edges = np.geomspace(45, 10000, BANDS + 1)
    wide, wfreq = stft(x, 4096)
    take = (np.arange(int(seconds * BAND_FPS)) * FPS / BAND_FPS).astype(int).clip(0, len(wide) - 1)
    spectrum = np.stack(
        [wide[:, (wfreq >= lo) & (wfreq < max(hi, lo + 6))].max(1)
         for lo, hi in zip(edges[:-1], edges[1:])], 1)
    spectrum = np.log1p(3000 * spectrum)[take]
    lo, hi = np.percentile(spectrum, 5, axis=0), np.percentile(spectrum, 99.5, axis=0)
    spectrum = np.clip((spectrum - lo) / (hi - lo), 0, 1) ** 1.5
    level = np.abs(x[: len(x) // 882 * 882].reshape(-1, 882)).max(1)  # 25 a second
    hits = np.clip(hits / np.percentile(hits, 97), 0, 1)

    with open(target, "w") as out:
        json.dump(
            {"seconds": round(seconds, 2), "bpm": round(bpm, 2), "offset": round(offset, 3), "steps": steps,
             "notes": notes, "hits": digits(hits),
             "bands": BANDS, "bandFps": BAND_FPS, "spectrum": digits(spectrum),
             "levelFps": 25, "level": digits(level / level.max())},
            out, separators=(",", ":"))
    print(f"{bpm} BPM, first bar at {offset:.3f}s, {steps} steps, {len(notes)} notes; bar scores {np.round(score, 2)}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
