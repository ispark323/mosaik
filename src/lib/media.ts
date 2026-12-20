import { PUBLIC_MEDIA_BASE_URL } from 'astro:env/client';

const ABSOLUTE = /^(?:[a-z]+:)?\/\//i;

/**
 * Every media URL goes through here.
 * - absolute URLs, data: URIs and root-relative paths (/covers/x.svg) pass through
 * - anything else is an R2 object key, prefixed with the media base URL
 * Phase 2: pass the tenant's base explicitly.
 */
export function mediaUrl(src: string, base?: string): string;
export function mediaUrl(src: string | undefined, base?: string): string | undefined;
export function mediaUrl(src: string | undefined, base = PUBLIC_MEDIA_BASE_URL) {
  if (!src) return undefined;
  if (ABSOLUTE.test(src) || src.startsWith('/') || src.startsWith('data:')) return src;
  const key = src.replace(/^\/+/, '');
  return base ? `${base.replace(/\/+$/, '')}/${key}` : `/media/${key}`;
}
