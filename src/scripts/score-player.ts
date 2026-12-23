/** Behaviour of ScorePlayer.astro: every panel is drawn from the song's score at the current time. */
import { clamp, onPage, setupSong } from './song';

/** Written by scripts/analyze-song.py. Strings hold one base-36 digit per value. */
interface ScoreFile {
  bpm: number;
  /** Seconds before the first bar. */
  offset: number;
  steps: number;
  /** Start and length in sixteenths, MIDI pitch, strength 0-9. */
  notes: [number, number, number, number][];
  hits: string;
  bands: number;
  bandFps: number;
  spectrum: string;
  levelFps: number;
  /** Highest and lowest point of the wave, two digits per value. */
  rise: string;
  dip: string;
  /** For six ranges: place (0 left, 1 right) and spread. */
  stereo: string;
  /** Major key, 0 = C. */
  key: number;
  /** Start and length in sixteenths; 0-11 major, 12-23 minor. */
  chords: [number, number, number][];
  /** Start and length in bars, and which part it is. */
  form: [number, number, number][];
}
interface Pen {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
}
interface Moment {
  /** Seconds, and sixteenths since the first bar. */
  at: number;
  pos: number;
  bar: number;
}
type Panel = 'wave' | 'film' | 'roll' | 'steps' | 'dial' | 'chord' | 'stereo' | 'map';

const LOW = 36;
const HIGH = 88;
const BAR = 16;
/** The spectrum film is exposed over this many bars, then replaced. */
const FILM_BARS = 4;
const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
/** Keys written with flats: D♭, E♭, F, A♭, B♭. */
const FLAT_KEYS = [1, 3, 5, 8, 10];
const RANGES = [45, 110, 260, 600, 1500, 4000, 10000];
const TURN = Math.PI * 2;

const hertz = (midi: number) => Math.round(440 * 2 ** ((midi - 69) / 12));
const isBlack = (midi: number) => SHARP[midi % 12]!.length > 1;
const digits = (text: string) => Float32Array.from(text, (c) => parseInt(c, 36) / 35);
const fine = (text: string) =>
  Float32Array.from({ length: text.length / 2 }, (_, i) => parseInt(text.slice(i * 2, i * 2 + 2), 36) / 1295);
/** The same "random" number for the same seed, so jumping back shows the same dust. */
const noise = (seed: number) => {
  const x = Math.sin(seed * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

onPage('[data-score-player]', (root, signal) => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvases = Object.fromEntries(
    [...root.querySelectorAll<HTMLCanvasElement>('[data-panel]')].map((c) => [c.dataset.panel, c]),
  ) as Record<Panel, HTMLCanvasElement>;
  const style = getComputedStyle(root);
  const color = (token: string) => style.getPropertyValue(token).trim();
  const ink = color('--color-fg');
  const muted = color('--color-muted');
  const border = color('--color-border');
  const paper = color('--color-surface');
  const pale = color('--color-surface-2');
  const deep = color('--sheet-deep');
  const mark = color('--sheet-mark');
  const mint = color('--sheet-mint');
  const wash = color('--sheet-wash');
  const mono = color('--font-mono');

  const song = setupSong(root, signal, () => wake());
  root.querySelector('[data-cover]')!.addEventListener('click', () => song.toggle(), { signal });

  let raf = 0;
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  let draw: ((m: Moment) => void) | null = null;
  let score: ScoreFile | null = null;
  const step = () => 60 / score!.bpm / 4;

  function frame() {
    raf = 0;
    if (signal.aborted) return;
    const at = song.now();
    if (score && draw) {
      const pos = (at - score.offset) / step();
      draw({ at, pos, bar: Math.max(0, Math.floor(pos / BAR)) });
    }
    if (song.playing()) wake();
  }

  const url = root.dataset.score;
  if (url)
    void fetch(url, { signal })
      .then((res) => (res.ok ? (res.json() as Promise<ScoreFile>) : null))
      .catch(() => null) // The song plays without its panels.
      .then((file) => {
        if (!file || signal.aborted) return;
        score = file;
        draw = panels(file);
        root.querySelector('[data-tempo]')!.textContent = `${file.bpm} BPM`;
        wake();
      });

  const watch = new ResizeObserver(wake);
  Object.values(canvases).forEach((canvas) => watch.observe(canvas));
  void document.fonts.ready.then(wake);
  signal.addEventListener('abort', () => {
    watch.disconnect();
    cancelAnimationFrame(raf);
  });

  /** A cleared canvas, measured in CSS pixels. */
  function pen(panel: Panel): Pen | null {
    const canvas = canvases[panel];
    const ctx = canvas.getContext('2d');
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (!ctx || !w || !h) return null;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    return { ctx, w, h };
  }
  function text(
    ctx: CanvasRenderingContext2D,
    value: string,
    x: number,
    y: number,
    { size = 9, fill = muted, align = 'left' as CanvasTextAlign, weight = 500 } = {},
  ) {
    ctx.font = `${weight} ${size}px ${mono}`;
    ctx.fillStyle = fill;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
  }
  function stroke(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function panels(file: ScoreFile) {
    const { notes, bands, bandFps, levelFps } = file;
    const spectrum = digits(file.spectrum);
    const rise = fine(file.rise);
    const dip = fine(file.dip);
    const stereo = digits(file.stereo);
    const names = FLAT_KEYS.includes(file.key) ? FLAT : SHARP;
    const name = (midi: number) => `${names[midi % 12]}${Math.floor(midi / 12) - 1}`;
    root.querySelector<HTMLElement>('[data-key]')!.textContent =
      names[file.key] + root.querySelector<HTMLElement>('[data-key]')!.dataset.key!;
    const hits = digits(file.hits);
    const rows = Math.floor(spectrum.length / bands);
    const barSeconds = step() * BAR;
    /** Notes by the bar they start in. */
    const byBar: ScoreFile['notes'][] = [];
    for (const note of notes) (byBar[Math.floor(note[0] / BAR)] ??= []).push(note);
    const around = (bar: number, before: number, after: number) => {
      const found: ScoreFile['notes'] = [];
      for (let b = Math.max(0, bar - before); b <= bar + after; b++) found.push(...(byBar[b] ?? []));
      return found;
    };
    const spectrumAt = (at: number, band: number) => {
      const x = clamp(at * bandFps, 0, rows - 1.001);
      const row = Math.floor(x);
      const a = spectrum[row * bands + band]!;
      return a + (spectrum[(row + 1) * bands + band]! - a) * (x - row);
    };

    /** How loud range `r` of RANGES is now, against the rest of the song. */
    const loudness = (at: number, r: number) => {
      const a = Math.floor(bandOf(RANGES[r]!));
      const b = Math.max(a + 1, Math.floor(bandOf(RANGES[r + 1]!)));
      let sum = 0;
      if (at > 0) for (let k = a; k < b; k++) sum += spectrumAt(at, k);
      return clamp((sum / (b - a)) * 1.25);
    };

    // ---- 01 The last few seconds of loudness, now at the right edge.
    function wave({ at }: Moment) {
      const p = pen('wave');
      if (!p) return;
      const { ctx, w, h } = p;
      const seconds = 5;
      const [mid, reach] = [h / 2, h / 2 - 11];
      const right = w - 5;
      const last = Math.floor(at * levelFps);
      const count = seconds * levelFps;
      const gap = (right - 4) / count;
      const shift = (at * levelFps - last) * gap;
      ctx.strokeStyle = border;
      stroke(ctx, 4, mid, right, mid);
      // The wave's own highest and lowest points, joined into one outline.
      let peak = 0;
      let peakX = right;
      let peakY = mid;
      ctx.beginPath();
      ctx.moveTo(right, mid);
      for (const [side, half] of [
        [-1, rise],
        [1, dip],
      ] as const) {
        const path: [number, number][] = [];
        for (let i = 0; i <= count; i++) {
          const value = half[last - i] ?? 0;
          const x = right - i * gap - (i ? shift : 0);
          if (x < 4) break;
          path.push([x, mid + side * value * reach]);
          if (value > peak) [peak, peakX, peakY] = [value, x, mid + side * value * reach];
        }
        for (const [x, y] of side < 0 ? path : path.reverse()) ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = deep;
      ctx.globalAlpha = 0.25;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = deep;
      ctx.stroke();
      stroke(ctx, right, 9, right, h - 9);
      corners(ctx, 0.5, 0.5, w - 1, h - 1, 6, muted);
      const k = clamp(last, 0, rise.length - 1);
      const loud = Math.max(rise[k]!, dip[k]!);
      text(ctx, `${loud > 0.002 ? (20 * Math.log10(loud)).toFixed(1) : '−∞'} dB`, 6, h - 7);
      if (peak > 0.05 && w > 90) {
        ctx.strokeStyle = muted;
        ctx.strokeRect(peakX - 2, peakY - 2, 4, 4);
        text(ctx, `PEAK −${Math.max(0, (right - peakX) / gap / levelFps).toFixed(1)}s`, w - 8, 7, {
          align: 'right',
        });
      }
    }

    function corners(
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      size: number,
      stroked: string,
    ) {
      ctx.strokeStyle = stroked;
      for (const [cx, cy, dx, dy] of [
        [x, y, 1, 1],
        [x + w, y, -1, 1],
        [x, y + h, 1, -1],
        [x + w, y + h, -1, -1],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * size, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * size);
        ctx.stroke();
      }
    }

    // ---- 02 A film: low notes left, high notes right, exposed from top to bottom.
    const filmRows = Math.round(FILM_BARS * barSeconds * bandFps);
    const film = document.createElement('canvas');
    film.width = bands;
    film.height = filmRows;
    const filmPen = film.getContext('2d', { willReadFrequently: true })!;
    const pixels = filmPen.createImageData(bands, filmRows);
    filmPen.fillStyle = deep;
    filmPen.fillRect(0, 0, 1, 1);
    const [red, green, blue] = filmPen.getImageData(0, 0, 1, 1).data;
    let exposed = NaN;
    const bandOf = (hz: number) => (bands * Math.log(hz / 45)) / Math.log(10000 / 45);

    function filmPanel({ at, pos }: Moment) {
      const p = pen('film');
      if (!p) return;
      const { ctx, w, h } = p;
      const span = FILM_BARS * barSeconds;
      const since = at - file.offset;
      const index = Math.floor(since / span);
      const start = file.offset + index * span;
      const head = ((at - start) / span) * filmRows;
      // A new row is exposed about twelve times a second; between them the film stands still.
      const exposure = index * filmRows + Math.floor(head);
      if (exposure !== exposed) {
        exposed = exposure;
        for (let y = 0; y < filmRows; y++) {
          // Below the line the previous film still shows, fading.
          const old = y > head;
          const row = Math.floor((start + ((old ? y - filmRows : y) / filmRows) * span) * bandFps);
          const strength = old ? 0.22 : 1;
          for (let b = 0; b < bands; b++) {
            const i = (y * bands + b) * 4;
            pixels.data[i] = red!;
            pixels.data[i + 1] = green!;
            pixels.data[i + 2] = blue!;
            pixels.data[i + 3] = row >= 0 && row < rows ? spectrum[row * bands + b]! * strength * 200 : 0;
          }
        }
        filmPen.putImageData(pixels, 0, 0);
      }
      const [top, bottom] = [16, h - 17];
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(film, 5, top, w - 10, bottom - top);
      ctx.fillStyle = deep;
      ctx.globalAlpha = 0.4;
      for (let i = 0; i < 150; i++) {
        const size = noise(i + 0.7) > 0.94 ? 2 : 0.8;
        ctx.fillRect(4 + noise(i) * (w - 8), 4 + noise(i + 0.3) * (h - 8), size, size);
      }
      ctx.globalAlpha = 1;
      const y = top + (clamp(head, 0, filmRows) / filmRows) * (bottom - top);
      ctx.strokeStyle = mark;
      if (at > 0) stroke(ctx, 5, y, w - 5, y);

      // What sounds now, at its own frequency.
      ctx.strokeStyle = ink;
      ctx.setLineDash([2, 3]);
      let clear = -Infinity;
      const loud = at > 0 ? sounding(pos).slice(0, 3) : [];
      for (const [, , midi] of loud.sort((a, b) => a[2] - b[2])) {
        const x = 5 + (bandOf(hertz(midi)) / bands) * (w - 10);
        ctx.globalAlpha = 0.45;
        stroke(ctx, x, top, x, bottom);
        ctx.globalAlpha = 1;
        const tag = w > 150 ? `${name(midi)} ${hertz(midi)}` : name(midi);
        const wide = tag.length * 5.6 + 6;
        if (x > clear && x + wide / 2 < w) {
          text(ctx, tag, Math.max(x, wide / 2), 9, { fill: ink, align: 'center' });
          clear = x + wide;
        }
      }
      ctx.setLineDash([]);
      for (const hz of w > 150 ? [50, 100, 200, 500, 1000, 2000, 5000] : [100, 500, 2000])
        text(
          ctx,
          hz < 1000 ? String(hz) : `${hz / 1000}k`,
          Math.max(12, 5 + (bandOf(hz) / bands) * (w - 10)),
          h - 8,
          { size: 8, align: 'center' },
        );
    }

    /** Notes under the playhead, strongest first. */
    function sounding(pos: number) {
      return around(Math.floor(pos / BAR), 1, 0)
        .filter(([from, long]) => from <= pos && from + long > pos)
        .sort((a, b) => b[3] - a[3]);
    }

    // ---- 03 Piano roll. Notes turn to dust as they pass the line.
    const keys = 24;
    const head = (w: number) => keys + (w - keys) * 0.24;
    const perStep = (w: number) => Math.max(4.6, (w - keys) / (BAR * 4.5));

    function roll({ pos, bar }: Moment) {
      const p = pen('roll');
      if (!p) return;
      const { ctx, w, h } = p;
      const top = 15;
      const lane = (h - top) / (HIGH - LOW);
      const line = head(w);
      const unit = perStep(w);
      const x = (at: number) => line + (at - pos) * unit;
      const y = (midi: number) => top + (HIGH - 1 - midi) * lane;
      const now = new Set(sounding(pos).map((note) => note[2]));

      for (let midi = LOW; midi < HIGH; midi++) {
        if (isBlack(midi)) {
          ctx.fillStyle = pale;
          ctx.globalAlpha = 0.45;
          ctx.fillRect(keys, y(midi), w - keys, lane);
          ctx.globalAlpha = 1;
          ctx.fillStyle = ink;
          ctx.fillRect(0, y(midi), 9, lane);
        }
        if (now.has(midi) && song.now() > 0) {
          ctx.fillStyle = mark;
          ctx.fillRect(0, y(midi) - 0.5, keys - 3, lane + 1);
        }
        if (midi % 12 === 0) {
          ctx.strokeStyle = border;
          stroke(ctx, 0, y(midi) + lane, w, y(midi) + lane);
          text(ctx, name(midi), keys - 4, y(midi) + lane / 2, { size: 7, align: 'right' });
        }
      }
      const first = Math.max(0, Math.floor((pos - (line - keys) / unit) / BAR));
      const final = Math.ceil((pos + (w - line) / unit) / BAR);
      ctx.save();
      ctx.beginPath();
      ctx.rect(keys, 0, w - keys, h);
      ctx.clip();
      for (let b = first; b <= final; b++) {
        ctx.strokeStyle = border;
        stroke(ctx, x(b * BAR), top, x(b * BAR), h);
        text(ctx, String(b + 1), x(b * BAR) + 3, 7, { fill: ink });
      }
      const size = Math.max(2, lane * 0.8);
      for (const [from, long, midi, strength] of around(bar, 3, final - bar)) {
        const middle = y(midi) + (lane - size) / 2;
        const [a, b] = [x(from), x(from + long) - 1.5];
        if (b > line) {
          ctx.fillStyle = a <= line ? deep : mark;
          ctx.globalAlpha = 0.45 + strength * 0.06;
          ctx.fillRect(Math.max(a, line), middle, b - Math.max(a, line), size);
        }
        if (a < line) {
          ctx.fillStyle = mark;
          ctx.globalAlpha = 0.22;
          ctx.fillRect(a, middle, Math.min(b, line) - a, size);
        }
        // Dust: each grain leaves the line at its own moment within the note.
        if (reduced || a > line) continue;
        const grains = 16 + long * 9;
        for (let i = 0; i < grains; i++) {
          const seed = from * 31 + midi * 7 + i * 1.37;
          const age = pos - from - noise(seed) * long;
          const life = 3 + noise(seed + 0.1) * 6;
          if (age < 0 || age > life) continue;
          const drift = 1 - Math.exp(-age / 2.5);
          const px = line - age * unit * 0.8 + (noise(seed + 0.2) - 0.35) * 40 * drift;
          const py = middle + (noise(seed + 0.4) - 0.5) * 46 * drift;
          ctx.fillStyle = noise(seed + 0.5) > 0.5 ? mark : deep;
          ctx.globalAlpha = (1 - age / life) * 0.8;
          const grain = 1 + noise(seed + 0.6) * 1.3;
          ctx.fillRect(px, py, grain, grain);
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ink;
      stroke(ctx, line, top - 4, line, h);
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(line - 3.5, top - 7);
      ctx.lineTo(line + 3.5, top - 7);
      ctx.lineTo(line, top - 2);
      ctx.fill();
    }

    // ---- 04 Loudness by range, the sixteen steps of this bar, and the notes just played.
    let pads = { x: 0, y: 0, cell: 1 };
    function stepsPanel({ at, pos, bar }: Moment) {
      const p = pen('steps');
      if (!p) return;
      const { ctx, w, h } = p;
      const upper = h * 0.43;
      const rowH = upper / 6;
      const [from, to] = [w > 260 ? 74 : 44, w - 26];
      const count = Math.floor((to - from) / 5);
      for (let r = 0; r < 6; r++) {
        const value = loudness(at, r);
        const y = r * rowH;
        const short = (hz: number) => (hz < 1000 ? String(hz) : `${hz / 1000}k`);
        text(
          ctx,
          w > 260 ? `${short(RANGES[r]!)}–${short(RANGES[r + 1]!)}` : `${short(RANGES[r]!)}+`,
          0,
          y + rowH / 2,
          { fill: deep },
        );
        const lit = Math.round(value * count);
        for (let i = 0; i < count; i++) {
          ctx.fillStyle = i >= lit ? pale : i > count * 0.8 ? mint : deep;
          ctx.fillRect(from + i * 5, y + rowH * 0.2, 3.4, rowH * 0.6);
        }
        text(ctx, String(Math.round(value * 100)).padStart(3, '0'), w, y + rowH / 2, {
          fill: deep,
          align: 'right',
        });
      }

      const area = h - upper - 12;
      const cell = Math.min(area / 4, (w * 0.62) / 4);
      pads = { x: 0, y: upper + 12 + (area - cell * 4) / 2, cell };
      const current = Math.floor(pos) - bar * BAR;
      for (let i = 0; i < BAR; i++) {
        const x = pads.x + (i % 4) * cell;
        const y = pads.y + Math.floor(i / 4) * cell;
        const size = cell - 4;
        const cut = size * 0.22;
        const hit = hits[bar * BAR + i] ?? 0;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + size - cut, y);
        ctx.lineTo(x + size, y + cut);
        ctx.lineTo(x + size, y + size);
        ctx.lineTo(x, y + size);
        ctx.closePath();
        ctx.fillStyle = pale;
        ctx.fill();
        if (i <= current && hit > 0.12) {
          ctx.globalAlpha = 0.25 + hit * 0.75;
          ctx.fillStyle = hit > 0.45 ? mark : mint;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        if (i === current) {
          ctx.strokeStyle = ink;
          ctx.stroke();
        }
        if (cell > 26)
          text(ctx, String(i + 1), x + 4, y + 8, {
            size: 7,
            fill: i <= current && hit > 0.45 ? paper : muted,
          });
      }

      const played = around(bar, 1, 0)
        .filter((note) => note[0] <= pos && at > 0)
        .sort((a, b) => b[0] - a[0] || b[3] - a[3])
        .slice(0, 7);
      const size = Math.min(area / 7 / 1.12, w * 0.13);
      played.forEach(([start, long, midi], i) => {
        ctx.globalAlpha = 1 - i * 0.1;
        text(ctx, name(midi), w, upper + 12 + (i + 0.5) * (area / 7), {
          size,
          weight: 700,
          align: 'right',
          fill: start + long > pos ? deep : mark,
        });
      });
      ctx.globalAlpha = 1;
    }

    // ---- 05 One bar as one turn; pitch runs from the middle outwards.
    function dial({ at, pos, bar }: Moment) {
      const p = pen('dial');
      if (!p) return;
      const { ctx, w, h } = p;
      const outer = Math.min(w, h) / 2 - 13;
      const inner = outer * 0.32;
      if (outer < 10) return;
      const [cx, cy] = [w / 2, Math.min(h / 2, outer + 40)];
      const angle = (at_: number) => (at_ / BAR) * TURN - TURN / 4;
      const inBar = clamp(pos - bar * BAR, 0, BAR);
      const beat = Math.min(3, Math.floor(inBar / 4));
      const wedge = (a: number, b: number, r1: number, r2: number) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r2, a, b);
        ctx.arc(cx, cy, r1, b, a, true);
        ctx.closePath();
      };
      ctx.fillStyle = wash;
      for (const [b, strength] of [
        [beat, 0.65],
        [(beat + 2) % 4, 0.3],
      ] as const) {
        ctx.globalAlpha = strength;
        wedge(angle(b * 4), angle(b * 4 + 4), inner, outer);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = wash;
      const radius = (midi: number) => inner + ((midi - LOW + 0.5) / (HIGH - LOW)) * (outer - inner);
      for (let midi = LOW + 12; midi < HIGH; midi += 12) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius(midi - 0.5), 0, TURN);
        ctx.stroke();
      }
      ctx.strokeStyle = deep;
      for (const r of [inner, outer]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TURN);
        ctx.stroke();
      }
      ctx.lineWidth = Math.max(2.5, outer * 0.035);
      for (const [from, long, midi, strength] of byBar[bar] ?? []) {
        const s = from - bar * BAR;
        ctx.strokeStyle = s <= inBar && s + long > inBar && at > 0 ? deep : mark;
        ctx.globalAlpha = s <= inBar && at > 0 ? 0.5 + strength * 0.055 : 0.18;
        ctx.beginPath();
        ctx.arc(cx, cy, radius(midi), angle(s) + 0.02, angle(Math.min(BAR, s + long)) - 0.02);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
      ctx.strokeStyle = ink;
      const a = angle(inBar);
      stroke(
        ctx,
        cx + Math.cos(a) * inner,
        cy + Math.sin(a) * inner,
        cx + Math.cos(a) * (outer + 5),
        cy + Math.sin(a) * (outer + 5),
      );
      for (let b = 0; b < 4; b++)
        text(
          ctx,
          String(b + 1),
          cx + Math.cos(angle(b * 4)) * (outer + 8),
          cy + Math.sin(angle(b * 4)) * (outer + 8),
          { fill: b === beat ? ink : muted, align: 'center' },
        );
      text(ctx, String(bar + 1), cx, cy, {
        size: inner * 0.75,
        weight: 700,
        fill: ink,
        align: 'center',
      });
      text(ctx, `${beat + 1} / 4`, cx, cy + inner * 0.62, {
        size: Math.max(7, inner * 0.24),
        align: 'center',
      });
    }

    // ---- 06 The chord under the line, its keys, and the one that follows.
    const chordName = (chord: number) => names[chord % 12] + (chord > 11 ? 'm' : '');
    function chordPanel({ at, pos }: Moment) {
      const p = pen('chord');
      if (!p) return;
      const { ctx, w, h } = p;
      const index = file.chords.findLastIndex(([from]) => from <= pos);
      const current = at > 0 ? file.chords[index] : undefined;
      const next = file.chords[index + 1];
      const keysH = Math.min(30, h * 0.32);
      const size = Math.min(h - keysH - 14, w * 0.34, 52);
      const y = (h - keysH) / 2;
      text(ctx, current ? chordName(current[2]) : '–', 0, y, { size, weight: 700, fill: deep });
      if (next) {
        text(ctx, chordName(next[2]), w, y - 6, {
          size: size * 0.42,
          weight: 700,
          fill: mark,
          align: 'right',
        });
        const beats = Math.max(1, Math.ceil((next[0] - Math.max(0, pos)) / 4));
        text(ctx, `→ ${beats}`, w, y + size * 0.3 + 2, { align: 'right' });
      }
      const root_ = current ? current[2] % 12 : 0;
      const tones = current ? [root_, (root_ + (current[2] > 11 ? 3 : 4)) % 12, (root_ + 7) % 12] : [];
      const wide = w / 7;
      const top = h - keysH;
      ctx.strokeStyle = border;
      for (const black of [false, true]) {
        let white = 0;
        for (let tone = 0; tone < 12; tone++) {
          const dark = isBlack(tone);
          if (dark === black) {
            const lit = tones.includes(tone);
            ctx.fillStyle = lit ? (tone === root_ ? deep : mark) : dark ? ink : paper;
            if (dark) ctx.fillRect(white * wide - wide * 0.3, top, wide * 0.6, keysH * 0.6);
            else {
              ctx.fillRect(white * wide, top, wide, keysH);
              ctx.strokeRect(white * wide + 0.5, top + 0.5, wide - 1, keysH - 1);
            }
          }
          if (!dark) white++;
        }
      }
    }

    // ---- 07 Six ranges, low at the bottom: where each sits between the ears and how wide it is.
    function stereoPanel({ at }: Moment) {
      const p = pen('stereo');
      if (!p) return;
      const { ctx, w, h } = p;
      const [left, right, bottom] = [2, w - 2, h - 14];
      const rowH = bottom / 6;
      const x = clamp(at * bandFps, 0, stereo.length / 12 - 1.001);
      const row = Math.floor(x);
      const value = (i: number) => {
        const a = stereo[row * 12 + i]!;
        return a + (stereo[(row + 1) * 12 + i]! - a) * (x - row);
      };
      ctx.strokeStyle = border;
      ctx.setLineDash([2, 3]);
      stroke(ctx, w / 2, 0, w / 2, bottom);
      ctx.setLineDash([]);
      for (let r = 0; r < 6; r++) {
        const y = bottom - (r + 1) * rowH;
        ctx.fillStyle = pale;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(left, y + rowH / 2 - 0.5, right - left, 1);
        if (at <= 0) continue;
        const middle = left + value(r * 2) * (right - left);
        const half = Math.max(1.5, (value(r * 2 + 1) * (right - left)) / 2);
        const [a, b] = [Math.max(left, middle - half), Math.min(right, middle + half)];
        ctx.fillStyle = r % 2 ? mark : deep;
        ctx.globalAlpha = 0.2 + loudness(at, r) * 0.7;
        ctx.fillRect(a, y + rowH * 0.18, b - a, rowH * 0.64);
        ctx.globalAlpha = 1;
        ctx.fillStyle = ink;
        ctx.fillRect(middle - 0.75, y + rowH * 0.1, 1.5, rowH * 0.8);
      }
      ctx.globalAlpha = 1;
      text(ctx, 'L', left, h - 5, { fill: ink });
      text(ctx, 'R', right, h - 5, { fill: ink, align: 'right' });
    }

    // ---- 08 The whole song; parts that sound alike share a letter and a color.
    const times = file.form.map(([, , part]) => file.form.filter((f) => f[2] === part).length);
    const ranked = [...new Set(file.form.map((f) => f[2]))]
      .map((part) => ({ part, count: file.form.filter((f) => f[2] === part).length }))
      .filter(({ count }) => count > 1)
      .sort((a, b) => b.count - a.count || a.part - b.part)
      .map(({ part }) => part);
    const partColors = [1, 2, 3, 4].map((n) => color(`--sheet-part-${n}`));
    const once = color('--sheet-part-once');
    const phraseAt = (seconds: number) =>
      Math.max(
        0,
        file.form.findLastIndex(([from]) => file.offset + from * barSeconds <= seconds),
      );

    function mapPanel({ at }: Moment) {
      const p = pen('map');
      if (!p) return;
      const { ctx, w, h } = p;
      const x = (seconds: number) => (clamp(seconds, 0, song.length()) / song.length()) * w;
      const top = 2;
      const height = h - top * 2;
      const current = at > 0 ? phraseAt(at) : -1;
      file.form.forEach(([from, long, part], i) => {
        const a = x(file.offset + from * barSeconds);
        const b = x(file.offset + (from + long) * barSeconds) - 2;
        ctx.fillStyle = (times[i]! > 1 && partColors[ranked.indexOf(part)]) || once;
        ctx.globalAlpha = i === current ? 1 : 0.6;
        ctx.fillRect(a, top, b - a, height);
        ctx.globalAlpha = 1;
        if (i === current) {
          ctx.strokeStyle = ink;
          ctx.strokeRect(a + 0.5, top + 0.5, b - a - 1, height - 1);
        }
      });
      // Loudness of the whole song over the parts.
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.3;
      const each = levelFps * song.length();
      for (let px = 0; px < w; px += 2) {
        const [from, to] = [Math.floor((px / w) * each), Math.floor(((px + 2) / w) * each)];
        let loud = 0;
        for (let k = from; k <= to; k++) loud = Math.max(loud, rise[k] ?? 0, dip[k] ?? 0);
        const tall = loud * height * 0.5;
        ctx.fillRect(px, top + height - tall, 1.2, tall);
      }
      ctx.globalAlpha = 1;
      file.form.forEach(([from, , part]) =>
        text(ctx, String.fromCharCode(65 + part), x(file.offset + from * barSeconds) + 5, top + 9, {
          fill: ink,
          weight: 700,
          size: 10,
        }),
      );
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.5;
      stroke(ctx, x(at), 0, x(at), h);
    }

    // ---- Hands

    const place = (e: PointerEvent, canvas: HTMLCanvasElement) => {
      const box = canvas.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top, w: box.width, h: box.height };
    };
    const position = () => (song.now() - file.offset) / step();
    const go = (pos: number) => song.seek(file.offset + pos * step());
    const thisBar = () => Math.max(0, Math.floor(position() / BAR));

    let grab: { x: number; pos: number; moved: boolean } | null = null;
    canvases.roll.addEventListener(
      'pointerdown',
      (e) => {
        grab = { x: e.clientX, pos: position(), moved: false };
        canvases.roll.setPointerCapture(e.pointerId);
      },
      { signal },
    );
    canvases.roll.addEventListener(
      'pointermove',
      (e) => {
        if (!grab) return;
        const by = e.clientX - grab.x;
        if (Math.abs(by) > 4) grab.moved = true;
        if (grab.moved) go(grab.pos - by / perStep(canvases.roll.clientWidth));
      },
      { signal },
    );
    canvases.roll.addEventListener(
      'pointerup',
      (e) => {
        const { x, w } = place(e, canvases.roll);
        if (grab && !grab.moved) go(position() + (x - head(w)) / perStep(w));
        grab = null;
      },
      { signal },
    );
    canvases.roll.addEventListener('pointercancel', () => (grab = null), { signal });
    canvases.steps.addEventListener(
      'click',
      (e) => {
        const { x, y } = place(e as PointerEvent, canvases.steps);
        const [col, row] = [Math.floor((x - pads.x) / pads.cell), Math.floor((y - pads.y) / pads.cell)];
        if (col < 0 || col > 3 || row < 0 || row > 3) return;
        go(thisBar() * BAR + row * 4 + col + 0.01);
      },
      { signal },
    );
    canvases.dial.addEventListener(
      'click',
      (e) => {
        const { x, y, w, h } = place(e as PointerEvent, canvases.dial);
        const outer = Math.min(w, h) / 2 - 13;
        const [dx, dy] = [x - w / 2, y - Math.min(h / 2, outer + 40)];
        if (Math.hypot(dx, dy) > outer + 13) return;
        const turn = (Math.atan2(dy, dx) / TURN + 1.25) % 1;
        go(thisBar() * BAR + turn * BAR);
      },
      { signal },
    );

    // The bar below goes anywhere; the map goes to the start of a part.
    canvases.map.addEventListener(
      'click',
      (e) => {
        const { x, w } = place(e as PointerEvent, canvases.map);
        const [from] = file.form[phraseAt((x / w) * song.length())]!;
        song.seek(file.offset + from * barSeconds + 0.01);
      },
      { signal },
    );

    return (m: Moment) => {
      wave(m);
      filmPanel(m);
      roll(m);
      stepsPanel(m);
      dial(m);
      chordPanel(m);
      stereoPanel(m);
      mapPanel(m);
    };
  }
});
