import type { Lang } from '../../site.config';
import type { WorkType } from './content/types';
import { t, typeLabel } from './i18n';

export interface NavItem {
  label: string;
  href: string;
  /** Narrower views of the same section. */
  children?: NavItem[];
}

/** `types`: the work types that have something to show. */
export const navItems = (lang: Lang, types: WorkType[]): NavItem[] => [
  {
    label: t('nav.work', lang),
    href: '/',
    children: types.map((type) => ({ label: typeLabel(type, lang), href: `/works/${type}` })),
  },
  { label: t('nav.likes', lang), href: '/likes' },
  { label: t('nav.about', lang), href: '/about' },
];

export const inSection = (item: NavItem, current: string) =>
  item.href === current || !!item.children?.some((child) => child.href === current);

/** For aria-current: the page itself, or a section it belongs to. */
export const currentState = (item: NavItem, current: string, exact: boolean) =>
  item.href === current && exact ? 'page' : inSection(item, current) ? 'true' : undefined;
