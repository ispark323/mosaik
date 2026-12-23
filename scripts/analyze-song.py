#!/usr/bin/env python3
"""Read a song and write what the score player draws: beat grid, notes, chords, form,
spectrum, level and stereo.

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
RANGES = [45, 110, 260, 600, 1500, 4000, 10000]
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


def pairs(values):
    """Two digits per value: decibels of quiet moments need the extra steps."""
    whole = np.clip(np.rint(np.asarray(values) * 1295), 0, 1295).astype(int)
    return "".join(DIGITS[v // 36] + DIGITS[v % 36] for v in whole)


def harmony(x, seconds, offset, beat):
    """Key, one chord per beat (smoothed), and which four-bar phrases are alike."""
    spectrum, freq = stft(x, 8192)
    chroma, bass = np.zeros((2, len(spectrum), 12))
    for m in range(36, 84):
        h = 440 * 2 ** ((m - 69) / 12)
        near = (freq > h * 2 ** (-0.4 / 12)) & (freq < h * 2 ** (0.4 / 12))
        if near.any():
            v = np.sqrt(spectrum[:, near].max(1))
            chroma[:, m % 12] += v
            if m < 52:
                bass[:, m % 12] += v
    mean = lambda curve, a, b: curve[int(a * FPS) : max(int(b * FPS), int(a * FPS) + 1)].mean(0)
    profile = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
    key = int(np.argmax([np.corrcoef(np.roll(profile, k), chroma.mean(0))[0, 1] for k in range(12)]))

    # Chords 0-11 major, 12-23 minor; those of the key are a little likelier, changes a little costly.
    own = {(key + a) % 12 + 12 * minor for a, minor in ((0, 0), (2, 1), (4, 1), (5, 0), (7, 0), (9, 1))}
    beats = int((seconds - offset) / beat)
    fit = np.zeros((beats, 24))
    for b in range(beats):
        at = offset + b * beat
        c, low = mean(chroma, at, at + beat), mean(bass, at, at + beat)
        c = c - np.median(c)
        c /= np.linalg.norm(c) + 1e-9
        low = (low - low.min()) / (np.ptp(low) + 1e-9)
        for i in range(24):
            tones = [i % 12, (i + (3 if i > 11 else 4)) % 12, (i + 7) % 12]
            fit[b, i] = c[tones].sum() - 0.25 * c.sum() + 0.25 * low[i % 12] + 0.22 * (i in own)
    total, back = fit[0], []
    for b in range(1, beats):
        cost = 0.55 if b % 4 == 0 else 0.9 if b % 2 == 0 else 1.65
        best = int(total.argmax())
        moved = total[best] - cost
        back.append(np.where(total >= moved, np.arange(24), best))
        total = np.maximum(total, moved) + fit[b]
    path = [int(total.argmax())]
    for link in back[::-1]:
        path.append(int(link[path[-1]]))
    path = path[::-1]
    starts = [b for b in range(beats) if b == 0 or path[b] != path[b - 1]]
    chords = [[b * 4, (e - b) * 4, path[b]] for b, e in zip(starts, starts[1:] + [beats])]

    # Form: phrases of four bars, grouped by chords first and sound second.
    bar = beat * 4
    bars = beats // 4
    wide, wfreq = stft(x, 2048)
    edges = np.geomspace(60, 9000, 21)
    colour = np.stack([np.log(1e-6 + wide[:, (wfreq >= a) & (wfreq < b)].mean(1)) for a, b in zip(edges, edges[1:])], 1)
    tone = np.array([mean(colour, offset + i * bar, offset + (i + 1) * bar) for i in range(bars)])
    tone = (tone - tone.mean(0)) / tone.std(0)
    tone /= np.linalg.norm(tone, axis=1, keepdims=True)
    half = np.array([[mean(chroma, offset + (i + q / 2) * bar, offset + (i + (q + 1) / 2) * bar) for q in (0, 1)] for i in range(bars)])
    half -= half.mean((0, 1))
    half /= np.linalg.norm(half, axis=2, keepdims=True)
    alike = lambda i, j: 0.7 * (half[i] * half[j]).sum(1).mean() + 0.3 * tone[i] @ tone[j]
    every = np.array([[alike(i, j) for j in range(bars)] for i in range(bars)])
    edge = {i: every[i - 4 : i, i - 4 : i].mean() + every[i : i + 4, i : i + 4].mean() - 2 * every[i - 4 : i, i : i + 4].mean()
            for i in range(4, bars - 3)}
    phase = max(range(4), key=lambda p: np.mean([v for i, v in edge.items() if i % 4 == p]))
    phrases = ([(0, phase)] if phase else []) + [(i, min(4, bars - i)) for i in range(phase, bars, 4)]
    full = [n for n, (_, long) in enumerate(phrases) if long == 4]
    groups = [[n] for n in full]
    link = lambda g, h: np.mean([np.mean([alike(phrases[a][0] + i, phrases[b][0] + i) for i in range(4)]) for a in g for b in h])
    while len(groups) > 1:
        score, a, b = max((link(g, h), i, j) for i, g in enumerate(groups) for j, h in enumerate(groups) if i < j)
        if score < 0.3:
            break
        groups[a] += groups.pop(b)
    groups += [[n] for n in range(len(phrases)) if n not in full]
    groups.sort(key=min)
    letter = {n: i for i, g in enumerate(groups) for n in g}
    return key, chords, [[start, long, letter[n]] for n, (start, long) in enumerate(phrases)]


def width(stereo):
    """For six ranges: where the sound sits (0 left, 1 right) and how far it spreads."""
    left, right = stereo[:, 0], stereo[:, 1]
    (l, freq), (r, _), (mid, _), (side, _) = (stft(c.copy(), 2048) for c in (left, right, (left + right) / 2, (left - right) / 2))
    take = (np.arange(int(len(l) / FPS * BAND_FPS)) * FPS / BAND_FPS).astype(int)
    smooth = lambda v: np.convolve(v, np.ones(15) / 15, "same")[take]
    out = []
    for lo, hi in zip(RANGES, RANGES[1:]):
        near = (freq >= lo) & (freq < hi)
        a, b, m, s = (smooth((c[:, near] ** 2).sum(1)) + 1e-12 for c in (l, r, mid, side))
        out += [(b - a) / (b + a) / 2 + 0.5, np.sqrt(s / (s + m))]
    return np.stack(out, 1)


def main(source, target):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", source, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
        stdout=subprocess.PIPE, check=True,
    ).stdout
    stereo = np.frombuffer(raw, "<f4").reshape(-1, 2)
    x = stereo.mean(1)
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
    parts = x[: len(x) // 882 * 882].reshape(-1, 882)  # 25 a second
    rise, dip = np.maximum(parts.max(1), 0), np.maximum(-parts.min(1), 0)
    loudest = max(rise.max(), dip.max())
    key, chords, form = harmony(x, seconds, offset, beat)
    hits = np.clip(hits / np.percentile(hits, 97), 0, 1)

    with open(target, "w") as out:
        json.dump(
            {"seconds": round(seconds, 2), "bpm": round(bpm, 2), "offset": round(offset, 3), "steps": steps,
             "key": key, "chords": chords, "form": form,
             "notes": notes, "hits": digits(hits),
             "bands": BANDS, "bandFps": BAND_FPS, "spectrum": digits(spectrum),
             "levelFps": 25, "rise": pairs(rise / loudest), "dip": pairs(dip / loudest),
             "stereo": digits(width(stereo))},
            out, separators=(",", ":"))
    print("form", " ".join(chr(65 + g) for _, _, g in form), "| key", key)
    print(f"{bpm} BPM, first bar at {offset:.3f}s, {steps} steps, {len(notes)} notes; bar scores {np.round(score, 2)}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
