/**
 * Persistent bottom player. Mounted once in BaseLayout with transition:persist,
 * so playback survives View Transitions navigation.
 * Any element with data-play='<Track JSON>' (see PlayButton.astro) starts a track;
 * so does a `mosaik:play` CustomEvent with a Track as detail. [data-sound-toggle] buttons
 * play or pause the playlist.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type WaveSurfer from 'wavesurfer.js';
import { PLAY_EVENT, type AudioTrack, type Track } from '../../lib/player';
import './player.css';

interface Props {
  labels: { close: string; play: string; pause: string };
  /** Self-hosted tracks, played in order. */
  playlist: AudioTrack[];
  /** Shown on the lock screen. */
  artist: string;
}

const fmt = (s: number) => {
  if (!Number.isFinite(s)) return '0:00';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

async function loadPeaks(url?: string): Promise<number[][] | undefined> {
  if (!url) return undefined;
  try {
    const json: unknown = await (await fetch(url)).json();
    const data = Array.isArray(json) ? json : (json as { data?: unknown }).data;
    return Array.isArray(data) ? [data as number[]] : undefined;
  } catch {
    return undefined;
  }
}

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const absolute = (url: string) => new URL(url, location.href).href;

export default function AudioPlayer({ labels, playlist, artist }: Props) {
  const [track, setTrack] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState({ current: 0, total: 0 });
  const waveRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<Track | null>(null);
  // One plain <audio> for every track. Phones keep it playing with the screen off, and
  // only let the next track start in the background if the element is reused.
  const mediaRef = useRef<HTMLAudioElement | null>(null);

  const change = useCallback((next: Track | null) => {
    trackRef.current = next;
    setTrack(next);
  }, []);

  const start = useCallback(
    (next: Track) => {
      const media = (mediaRef.current ??= new Audio());
      if (next.kind === 'audio') {
        media.src = absolute(next.src);
        media.play().catch((err: unknown) => console.warn('[player] play() rejected', err));
      } else {
        media.pause();
      }
      setTime({ current: 0, total: 0 });
      change(next);
    },
    [change],
  );

  const toggle = useCallback(() => {
    const media = mediaRef.current;
    if (!media) return;
    if (media.paused) void media.play().catch(() => undefined);
    else media.pause();
  }, []);

  /** Next (1) or previous (-1) track, wrapping around. */
  const skip = useCallback(
    (step: 1 | -1) => {
      const current = trackRef.current;
      if (current?.kind !== 'audio' || !playlist.length) return;
      const index = playlist.findIndex((item) => item.src === current.src);
      start(playlist[(index + step + playlist.length) % playlist.length]!);
    },
    [playlist, start],
  );

  const close = useCallback(() => {
    mediaRef.current?.pause();
    change(null);
  }, [change]);

  // Delegate clicks from any [data-play] or [data-sound-toggle] element, on every page.
  useEffect(() => {
    const play = (next: Track) => {
      const current = trackRef.current;
      const same =
        current &&
        (current.kind === 'audio'
          ? next.kind === 'audio' && current.src === next.src
          : next.kind === 'mixcloud' && current.feed === next.feed);
      if (!same) start(next);
      else if (current.kind === 'audio') toggle();
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest('[data-sound-toggle]')) {
        if (trackRef.current?.kind === 'audio') toggle();
        else if (playlist[0]) start(playlist[0]);
        return;
      }
      const el = target?.closest<HTMLElement>('[data-play]');
      if (!el?.dataset.play) return;
      e.preventDefault();
      try {
        play(JSON.parse(el.dataset.play) as Track);
      } catch {
        /* malformed payload */
      }
    };
    const onEvent = (e: Event) => play((e as CustomEvent<Track>).detail);
    document.addEventListener('click', onClick);
    document.addEventListener(PLAY_EVENT, onEvent);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener(PLAY_EVENT, onEvent);
    };
  }, [playlist, start, toggle]);

  useEffect(() => {
    const media = (mediaRef.current ??= new Audio());
    const on = () => setPlaying(true);
    const off = () => setPlaying(false);
    const tick = () =>
      setTime({ current: media.currentTime, total: Number.isFinite(media.duration) ? media.duration : 0 });
    const ended = () => skip(1);
    media.addEventListener('play', on);
    media.addEventListener('pause', off);
    media.addEventListener('timeupdate', tick);
    media.addEventListener('durationchange', tick);
    media.addEventListener('ended', ended);
    return () => {
      media.removeEventListener('play', on);
      media.removeEventListener('pause', off);
      media.removeEventListener('timeupdate', tick);
      media.removeEventListener('durationchange', tick);
      media.removeEventListener('ended', ended);
    };
  }, [skip]);

  // A page without this player (the home) has its own sound, so go quiet on the way there.
  useEffect(() => () => mediaRef.current?.pause(), []);

  // Page-wide state for CSS and sound buttons. View Transitions reset <html>, so set it again after each.
  useEffect(() => {
    const sync = () => {
      const { dataset } = document.documentElement;
      dataset.player = track ? 'on' : 'off';
      dataset.playerKind = track?.kind ?? '';
      for (const button of document.querySelectorAll('[data-sound-toggle]')) {
        button.setAttribute('aria-pressed', String(playing));
      }
    };
    sync();
    document.addEventListener('astro:after-swap', sync);
    return () => document.removeEventListener('astro:after-swap', sync);
  }, [track, playing]);

  // Title, cover and buttons on the lock screen.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    session.metadata =
      track?.kind === 'audio'
        ? new MediaMetadata({
            title: track.title,
            artist: track.artist ?? artist,
            artwork: track.cover ? [{ src: absolute(track.cover) }] : [],
          })
        : null;
    session.setActionHandler('play', () => void mediaRef.current?.play());
    session.setActionHandler('pause', () => mediaRef.current?.pause());
    session.setActionHandler('nexttrack', playlist.length > 1 ? () => skip(1) : null);
    session.setActionHandler('previoustrack', playlist.length > 1 ? () => skip(-1) : null);
  }, [track, artist, playlist, skip]);

  // The waveform only draws and seeks; playback belongs to mediaRef. Loaded lazily.
  useEffect(() => {
    if (track?.kind !== 'audio' || !waveRef.current) return;
    let cancelled = false;
    let ws: WaveSurfer | null = null;
    (async () => {
      const [{ default: WaveSurferCtor }, peaks] = await Promise.all([
        import('wavesurfer.js'),
        loadPeaks(track.peaks),
      ]);
      if (cancelled || !waveRef.current || !mediaRef.current) return;
      ws = WaveSurferCtor.create({
        container: waveRef.current,
        media: mediaRef.current,
        url: absolute(track.src),
        peaks,
        duration: peaks ? track.duration : undefined,
        height: 36,
        barWidth: 2,
        barGap: 2,
        barRadius: 2,
        cursorWidth: 0,
        waveColor: cssVar('--color-border'),
        progressColor: cssVar('--type-music'),
      });
    })();
    return () => {
      cancelled = true;
      ws?.destroy();
    };
  }, [track]);

  if (!track) return null;

  return (
    <div className="player" role="region" aria-label="Audio player">
      {track.cover && <img className="player-cover" src={track.cover} alt="" width={48} height={48} />}
      <a className="player-title" href={track.href}>
        {track.title}
      </a>
      {track.kind === 'audio' ? (
        <>
          <button
            type="button"
            className="player-toggle"
            onClick={toggle}
            aria-label={playing ? labels.pause : labels.play}
          >
            {playing ? (
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M7 4v16l13-8z" fill="currentColor" />
              </svg>
            )}
          </button>
          <div className="player-wave" ref={waveRef} />
          <span className="player-time">
            {fmt(time.current)} / {fmt(time.total)}
          </span>
        </>
      ) : (
        <iframe
          className="player-mixcloud"
          title={track.title}
          src={`https://player-widget.mixcloud.com/widget/iframe/?hide_cover=1&mini=1&autoplay=1&hide_artwork=1&feed=${encodeURIComponent(track.feed)}`}
          allow="autoplay"
          loading="lazy"
        />
      )}
      <button type="button" className="player-close" onClick={close} aria-label={labels.close}>
        ×
      </button>
    </div>
  );
}
