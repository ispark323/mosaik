import type { Lang } from '../../site.config';
import { t } from './i18n';

export interface NavItem {
  label: string;
  href: string;
}

export const navItems = (lang: Lang): NavItem[] => [
  { label: t('nav.song', lang), href: '/' },
  { label: t('nav.work', lang), href: '/works' },
  { label: t('nav.likes', lang), href: '/likes' },
  { label: t('nav.about', lang), href: '/about' },
];

/** For aria-current: the page itself, or (not `exact`) the section it belongs to. */
export const currentState = (item: NavItem, current: string, exact: boolean) =>
  item.href === current ? (exact ? 'page' : 'true') : undefined;
