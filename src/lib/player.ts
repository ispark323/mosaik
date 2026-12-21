import { mediaUrl } from './media';
import type { Work, WorkOf } from './content/types';

/** What the persistent player needs. Serialised into data-play attributes. */
export type Track =
  | {
      kind: 'audio';
      src: string;
      peaks?: string;
      duration?: number;
      title: string;
      href: string;
      cover?: string;
    }
  | { kind: 'mixcloud'; feed: string; title: string; href: string; cover?: string };

export type AudioTrack = Extract<Track, { kind: 'audio' }>;

export const PLAY_EVENT = 'mosaik:play';

export function trackFromWork(work: WorkOf<'music'>): Track | undefined {
  const common = { title: work.title, href: `/works/${work.slug}`, cover: mediaUrl(work.cover) };
  if (work.audio) {
    return {
      kind: 'audio',
      src: mediaUrl(work.audio),
      peaks: mediaUrl(work.peaks),
      duration: work.duration,
      ...common,
    };
  }
  if (work.mixcloudUrl) {
    // Mixcloud widget wants the path part: /user/mix-name/
    return { kind: 'mixcloud', feed: new URL(work.mixcloudUrl).pathname, ...common };
  }
  return undefined;
}

/** Self-hosted tracks in order. Mixcloud embeds are left out: the page cannot control them. */
export function playlistFromWorks(works: Work[]): AudioTrack[] {
  return works.flatMap((work) => {
    const track = work.type === 'music' ? trackFromWork(work as WorkOf<'music'>) : undefined;
    return track?.kind === 'audio' ? [track] : [];
  });
}
