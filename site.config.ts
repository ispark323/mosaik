/**
 * Site-specific values live here and nowhere else.
 * Phase 2 will load an object of this shape per tenant (resolved from the Host header).
 */
export type Lang = 'ko' | 'en';

export interface SocialLink {
  label: string;
  url: string;
}

/** Music behind the whole site, started by the sound button. Only recordings that are free to use. */
export interface BackgroundTrack {
  title: string;
  /** Composer and performer, shown on the lock screen. */
  artist: string;
  /** Media key or root-relative URL. */
  audio: string;
  /** Precomputed waveform JSON, and the length in seconds it covers. */
  peaks?: string;
  duration?: number;
  /** Where the recording and its licence are described. */
  source: string;
}

export interface SiteConfig {
  name: string;
  /** Shown under the name in the hero. */
  tagline: Record<Lang, string>;
  description: Record<Lang, string>;
  domain: string;
  url: string;
  defaultLang: Lang;
  /** Folder name under src/themes/. */
  theme: string;
  social: SocialLink[];
  about: Record<Lang, string>;
  /** Without it, the sound button plays the site's own music. */
  background?: BackgroundTrack;
  hero: {
    /** '3d' renders the R3F scene on desktop; 'static' always uses the fallback. */
    mode: '3d' | 'static';
  };
}

export const siteConfig: SiteConfig = {
  name: 'Ian',
  tagline: {
    ko: '글, 그림, 음악, 논문, 그리고 만드는 것들',
    en: 'Writing, drawing, music, papers, and things I build',
  },
  description: {
    ko: 'Ian의 작업 아카이브',
    en: 'An archive of work by Ian',
  },
  domain: 'ian.shukream.com',
  url: 'https://ian.shukream.com',
  defaultLang: 'ko',
  theme: 'default',
  social: [
    // { label: 'GitHub', url: 'https://github.com/…' },
    // { label: 'Mixcloud', url: 'https://www.mixcloud.com/…' },
  ],
  about: {
    ko: '여러 장르를 오가며 만듭니다. 이 페이지는 자기소개로 바꿔 주세요.',
    en: 'I make things across several media. Replace this with your bio.',
  },
  // CC0 recording by Wikimedia Commons user Fopseh.
  background: {
    title: 'Cello Suite No. 1 in G Major: Prélude',
    artist: 'J. S. Bach · Chris (Fopseh)',
    audio: '/audio/bach-cello-suite-1-prelude.m4a',
    peaks: '/audio/bach-cello-suite-1-prelude.peaks.json',
    duration: 154.7,
    source:
      'https://commons.wikimedia.org/wiki/File:Bach_Cello_Suite_1_Prelude_(BWV_1007)_Played_by_Chris.ogg',
  },
  hero: { mode: '3d' },
};
