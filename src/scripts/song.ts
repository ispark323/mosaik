/** One song on a page of its own: sound, keys and lock-screen controls. */
export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Wires `[data-toggle]`, `[data-line]` (range) and `[data-time]` inside `root` to the song in its
 * data attributes. `change` runs when it starts, stops or jumps.
 */
export function setupSong(root: HTMLElement, signal: AbortSignal, change: () => void = () => {}) {
  const button = root.querySelector<HTMLButtonElement>('[data-toggle]')!;
  const line = root.querySelector<HTMLInputElement>('[data-line]')!;
  const time = root.querySelector<HTMLElement>('[data-time]')!;
  const { src = '', title = '', artist = '', artwork } = root.dataset;
  const media = new Audio();
  media.preload = 'auto';
  media.src = src;
  const length = () =>
    (Number.isFinite(media.duration) && media.duration) || Number(root.dataset.duration) || 1;

  /** Hosts without byte ranges cannot seek a stream, so the whole file is fetched and swapped in. */
  void fetch(src, { signal })
    .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status)))))
    .then((blob) => {
      const url = URL.createObjectURL(blob);
      signal.addEventListener('abort', () => URL.revokeObjectURL(url));
      const at = media.currentTime;
      const playing = !media.paused;
      media.src = url;
      media.currentTime = at;
      if (playing) void media.play().catch(() => undefined);
    })
    .catch(() => undefined); // The stream itself still plays.

  const play = () => {
    if (media.ended) media.currentTime = 0;
    void media.play().catch(() => undefined);
  };
  const toggle = () => (media.paused ? play() : media.pause());
  const seek = (to: number) => {
    media.currentTime = clamp(to, 0, length() - 0.05);
    label();
    change();
  };

  // currentTime moves in steps on some phones; carry it forward between them.
  let base = 0;
  let baseAt = 0;
  const now = () => {
    const stamp = performance.now();
    if (media.currentTime !== base) {
      base = media.currentTime;
      baseAt = stamp;
    }
    return media.paused ? base : base + Math.min(0.3, (stamp - baseAt) / 1000);
  };

  const label = () => {
    const at = media.currentTime;
    time.textContent = `${clock(at)} / ${clock(length())}`;
    line.max = String(length());
    line.value = String(at);
    line.setAttribute('aria-valuetext', clock(at));
    line.style.setProperty('--played', `${(at / length()) * 100}%`);
  };
  const state = () => {
    root.toggleAttribute('data-playing', !media.paused);
    button.setAttribute(
      'aria-label',
      (media.paused ? button.dataset.labelPlay : button.dataset.labelPause) ?? '',
    );
    label();
    change();
  };
  for (const name of ['play', 'pause', 'ended', 'seeked']) media.addEventListener(name, state, { signal });
  for (const name of ['timeupdate', 'durationchange']) media.addEventListener(name, label, { signal });

  button.addEventListener('click', toggle, { signal });
  line.addEventListener('input', () => seek(Number(line.value)), { signal });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const jump = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
      if (jump) seek(media.currentTime + jump);
      else if (e.key === 'Home') seek(0);
      else if (e.key === ' ' && e.target !== button) toggle();
      else return;
      e.preventDefault();
    },
    { signal },
  );

  if ('mediaSession' in navigator) {
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({
      title,
      artist,
      artwork: artwork ? [{ src: new URL(artwork, location.href).href }] : [],
    });
    session.setActionHandler('play', play);
    session.setActionHandler('pause', () => media.pause());
    session.setActionHandler('seekto', (e) => e.seekTime !== undefined && seek(e.seekTime));
  }
  signal.addEventListener('abort', () => media.pause());
  label();
  return { now, length, toggle, seek, playing: () => !media.paused };
}

/** Runs `setup` on each visit to a page holding `selector`, and aborts its signal on leaving. */
export function onPage(selector: string, setup: (root: HTMLElement, signal: AbortSignal) => void) {
  let stay: AbortController | null = null;
  const leave = () => {
    stay?.abort();
    stay = null;
  };
  document.addEventListener('astro:page-load', () => {
    leave();
    const root = document.querySelector<HTMLElement>(selector);
    if (!root) return;
    stay = new AbortController();
    setup(root, stay.signal);
  });
  document.addEventListener('astro:before-swap', leave);
}
