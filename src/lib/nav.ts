import type { Lang } from '../../site.config';
import { WORK_TYPES } from './content/schema';
import { t, typeLabel } from './i18n';

export interface NavItem {
  label: string;
  href: string;
}

export const navItems = (lang: Lang): NavItem[] => [
  { label: t('nav.work', lang), href: '/' },
  ...WORK_TYPES.map((type) => ({ label: typeLabel(type, lang), href: `/works/${type}` })),
  { label: t('nav.about', lang), href: '/about' },
];
