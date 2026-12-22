/**
 * The only place that knows where works come from.
 * Phase 1: Astro Content Collections. Phase 2: swap the bodies of these
 * functions for Postgres queries; signatures stay the same.
 */
import { getCollection, getEntry, render, type CollectionEntry } from 'astro:content';
import { LIKE_KINDS, WORK_TYPES, type WorkType } from './schema';
import type { Like, TypeCounts, Work } from './types';

export * from './types';
export { WORK_TYPES, isWorkType } from './schema';

type Entry = CollectionEntry<'works'>;

function estimateReadingTime(body = ''): number {
  const hangul = (body.match(/[\u3131-\uD79D]/g) ?? []).length;
  const words = body
    .replace(/[\u3131-\uD79D]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  // ~500 Korean characters or ~220 English words per minute.
  return Math.max(1, Math.round(hangul / 500 + words / 220));
}

function toWork(entry: Entry): Work {
  const work = { ...entry.data, slug: entry.id } as Work;
  if (work.type === 'writing' && !work.readingTime) {
    work.readingTime = estimateReadingTime(entry.body);
  }
  return work;
}

const byDateDesc = (a: Work, b: Work) => b.date.getTime() - a.date.getTime();

export async function getWorks(options: { type?: WorkType } = {}): Promise<Work[]> {
  const entries = await getCollection(
    'works',
    (e) => e.data.publish && (!options.type || e.data.type === options.type),
  );
  return entries.map(toWork).sort(byDateDesc);
}

export function getWorksByType(type: WorkType): Promise<Work[]> {
  return getWorks({ type });
}

export async function getWork(slug: string): Promise<Work | undefined> {
  const entry = await getEntry('works', slug);
  return entry && entry.data.publish ? toWork(entry) : undefined;
}

/** Rendered body of a work. Phase 2 returns stored HTML instead of a component. */
export async function getWorkBody(slug: string) {
  const entry = await getEntry('works', slug);
  if (!entry) return undefined;
  const { Content } = await render(entry);
  return Content;
}

/** Grouped by kind, in the order of LIKE_KINDS. */
export async function getLikes(): Promise<Like[]> {
  const entries = await getCollection('likes', (e) => e.data.publish);
  return entries
    .map((e) => ({ ...e.data, slug: e.id }))
    .sort((a, b) => LIKE_KINDS.indexOf(a.kind) - LIKE_KINDS.indexOf(b.kind) || a.slug.localeCompare(b.slug));
}

/** The types that have at least one work. */
export function typesIn(works: Work[]): WorkType[] {
  const counts = countByType(works);
  return WORK_TYPES.filter((type) => counts[type] > 0);
}

export function countByType(works: Work[]): TypeCounts {
  const counts = Object.fromEntries(WORK_TYPES.map((t) => [t, 0])) as TypeCounts;
  for (const w of works) counts[w.type] += 1;
  return counts;
}
