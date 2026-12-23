import type { Lang } from '../../site.config';
import type { WorkType } from './content/types';

export type { Lang };

const strings = {
  'nav.song': { ko: '노래', en: 'Song' },
  'nav.work': { ko: '만든 것', en: 'Made' },
  'nav.likes': { ko: '좋아하는 것', en: 'Loved' },
  'nav.mosaic': { ko: '모자이크', en: 'Mosaic' },
  'nav.close': { ko: '닫기', en: 'Close' },
  'home.works': { ko: '작업 목록', en: 'Works' },
  'home.invert': { ko: '색 반전', en: 'Invert color' },
  'home.sound': { ko: '소리', en: 'Sound' },
  'nav.about': { ko: '소개', en: 'About' },
  'type.writing': { ko: '글', en: 'Writing' },
  'type.art': { ko: '그림', en: 'Art' },
  'type.music': { ko: '음악', en: 'Music' },
  'type.paper': { ko: '논문', en: 'Papers' },
  'type.project': { ko: '프로젝트', en: 'Projects' },
  'work.minRead': { ko: '분 읽기', en: 'min read' },
  'work.next': { ko: '다음 작업', en: 'Next' },
  'work.empty': { ko: '아직 올린 작업이 없어요', en: 'Nothing here yet' },
  'work.play': { ko: '재생', en: 'Play' },
  'work.playMix': { ko: '믹스 듣기', en: 'Listen to mix' },
  'like.intro': {
    ko: '다른 사람이 만들었지만, 나를 설명해 주는 것들.',
    en: 'Made by others, but they say something about me.',
  },
  'like.mine': { ko: '내가 그린 것', en: 'My version' },
  'like.quote': { ko: '글귀', en: 'Words' },
  'like.painting': { ko: '그림', en: 'Painting' },
  'like.film': { ko: '영화', en: 'Film' },
  'like.music': { ko: '음악', en: 'Music' },
  'like.book': { ko: '책', en: 'Book' },
  'fact.reading': { ko: '분량', en: 'Length' },
  'fact.medium': { ko: '재료', en: 'Medium' },
  'fact.duration': { ko: '길이', en: 'Duration' },
  'fact.authors': { ko: '저자', en: 'Authors' },
  'fact.venue': { ko: '발표', en: 'Venue' },
  'fact.status': { ko: '상태', en: 'Status' },
  'fact.stack': { ko: '기술', en: 'Stack' },
  'fact.tags': { ko: '태그', en: 'Tags' },
  'paper.pdf': { ko: 'PDF', en: 'PDF' },
  'paper.arxiv': { ko: 'arXiv', en: 'arXiv' },
  'paper.cite': { ko: '인용', en: 'Cite' },
  'paper.copy': { ko: 'BibTeX 복사', en: 'Copy BibTeX' },
  'paper.copied': { ko: '복사됨', en: 'Copied' },
  'project.status.idea': { ko: '아이디어', en: 'Idea' },
  'project.status.building': { ko: '개발 중', en: 'Building' },
  'project.status.live': { ko: '운영 중', en: 'Live' },
  'project.status.archived': { ko: '종료', en: 'Archived' },
  'player.close': { ko: '플레이어 닫기', en: 'Close player' },
  'score.wave': { ko: '파형', en: 'Waveform' },
  'score.film': { ko: '스펙트럼', en: 'Spectrum' },
  'score.roll': { ko: '음', en: 'Notes' },
  'score.steps': { ko: '박자', en: 'Beat' },
  'score.dial': { ko: '마디', en: 'Bar' },
  'score.map': { ko: '지도', en: 'Map' },
  'score.chord': { ko: '화음', en: 'Chord' },
  'score.stereo': { ko: '좌우', en: 'Stereo' },
  'score.record': { ko: '기록', en: 'Record' },
  'record.made': { ko: '만든 날', en: 'Made' },
  'record.tools': { ko: '도구', en: 'Tools' },
  'record.length': { ko: '길이', en: 'Length' },
  'record.tempo': { ko: '빠르기', en: 'Tempo' },
  'record.key': { ko: '조성', en: 'Key' },
  'record.note': { ko: '메모', en: 'Note' },
  'record.estimate': {
    ko: '음, 화음, 조성, 지도는 소리를 분석해 추정한 값입니다.',
    en: 'Notes, chords, key and map are estimated from the sound.',
  },
  'key.major': { ko: ' 장조', en: ' major' },
  'player.position': { ko: '재생 위치', en: 'Position' },
  'player.play': { ko: '재생', en: 'Play' },
  'player.pause': { ko: '일시정지', en: 'Pause' },
  'notFound.title': { ko: '페이지를 찾을 수 없어요', en: 'Page not found' },
  'notFound.home': { ko: '홈으로', en: 'Go home' },
} satisfies Record<string, Record<Lang, string>>;

export type StringKey = keyof typeof strings;

export function t(key: StringKey, lang: Lang): string {
  return strings[key][lang];
}

export const typeLabel = (type: WorkType, lang: Lang) => t(`type.${type}`, lang);

export function formatDate(date: Date, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === 'ko' ? 'ko-KR' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

/** Seconds → m:ss */
export function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;
}
