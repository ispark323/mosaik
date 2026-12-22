import type { LikeData, WorkData, WorkType } from './schema';

export type { WorkType } from './schema';

type WithSlug<T> = T & { slug: string };

/** A work as components see it: plain data, no Astro/DB types. */
export type Work = WithSlug<WorkData>;
export type WorkOf<T extends WorkType> = Extract<Work, { type: T }>;

export type Like = WithSlug<LikeData>;

export type TypeCounts = Record<WorkType, number>;
