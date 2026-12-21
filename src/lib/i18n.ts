import type { Lang } from '../../site.config';
import type { WorkType } from './content/types';

export type { Lang };

const strings = {
  'nav.all': { ko: '전체', en: 'All' },
  'nav.work': { ko: '작업', en: 'Work' },
  'nav.mosaic': { ko: '모자이크', en: 'Mosaic' },
  'nav.close': { ko: '닫기', en: 'Close' },
  'home.view': { ko: '자세히 보기', en: 'See details' },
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
  'work.back': { ko: '← 모든 작업', en: '← All work' },
  'work.play': { ko: '재생', en: 'Play' },
  'work.playMix': { ko: '믹스 듣기', en: 'Listen to mix' },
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
  'player.play': { ko: '재생', en: 'Play' },
  'player.pause': { ko: '일시정지', en: 'Pause' },
  'notFound.title': { ko: '페이지를 찾을 수 없어요', en: 'Page not found' },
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
