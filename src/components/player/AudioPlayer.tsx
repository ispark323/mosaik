/**
 * Persistent bottom player. Mounted once in BaseLayout with transition:persist,
 * so playback survives View Transitions navigation.
 * Any element with data-play='<Track JSON>' (see PlayButton.astro) starts a track;
 * so does a `mosaik:play` CustomEvent with a Track as detail.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type WaveSurfer from 'wavesurfer.js';
import { PLAY_EVENT, type Track } from '../../lib/player';
import './player.css';

interface Props {
  labels: { close: string; play: string; pause: string };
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

export default function AudioPlayer({ labels }: Props) {
  const [track, setTrack] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState({ current: 0, total: 0 });
  const waveRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurfer | null>(null);

  const play = useCallback((next: Track) => {
    setTrack((prev) => {
      const same =
        prev &&
        prev.kind === next.kind &&
        (prev.kind === 'audio'
          ? prev.src === (next as typeof prev).src
          : prev.feed === (next as typeof prev).feed);
      if (same && prev.kind === 'audio') {
        void wsRef.current?.playPause();
        return prev;
      }
      return next;
    });
  }, []);

  // Delegate clicks from any [data-play] element, on every page.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>('[data-play]');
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
  }, [play]);

  useEffect(() => {
    document.documentElement.dataset.player = track ? 'on' : 'off';
  }, [track]);

  // (Re)create wavesurfer for audio tracks. Loaded lazily: pages without music never fetch it.
  useEffect(() => {
    if (track?.kind !== 'audio' || !waveRef.current) return;
    let cancelled = false;
    let ws: WaveSurfer | null = null;
    (async () => {
      const [{ default: WaveSurferCtor }, peaks] = await Promise.all([
        import('wavesurfer.js'),
        loadPeaks(track.peaks),
      ]);
      if (cancelled || !waveRef.current) return;
      ws = WaveSurferCtor.create({
        container: waveRef.current,
        url: track.src,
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
      wsRef.current = ws;
      ws.on('play', () => setPlaying(true));
      ws.on('pause', () => setPlaying(false));
      ws.on('finish', () => setPlaying(false));
      ws.on('timeupdate', (current) => setTime({ current, total: ws?.getDuration() ?? 0 }));
      ws.on('ready', (total) => setTime({ current: 0, total }));
      // Start once media is loaded; the user already interacted with the page, so autoplay is allowed.
      ws.once('ready', () => {
        void ws?.play().catch((err: unknown) => {
          console.warn('[player] play() rejected', err);
          setPlaying(false);
        });
      });
    })();
    return () => {
      cancelled = true;
      ws?.destroy();
      wsRef.current = null;
      setPlaying(false);
      setTime({ current: 0, total: 0 });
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
            onClick={() => void wsRef.current?.playPause()}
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
      <button type="button" className="player-close" onClick={() => setTrack(null)} aria-label={labels.close}>
        ×
      </button>
    </div>
  );
}
