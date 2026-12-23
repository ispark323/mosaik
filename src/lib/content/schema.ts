import { z } from 'astro/zod';

/**
 * Single schema for every work. Phase 1 validates Content Collections with it;
 * Phase 2 reuses it to validate rows from Postgres (common fields = columns,
 * type-specific fields = JSONB).
 */
export const WORK_TYPES = ['writing', 'art', 'music', 'paper', 'project'] as const;
export type WorkType = (typeof WORK_TYPES)[number];

export const isWorkType = (value: string): value is WorkType =>
  (WORK_TYPES as readonly string[]).includes(value);

const link = z.object({ label: z.string(), url: z.string() });

const base = {
  title: z.string().min(1),
  date: z.coerce.date(),
  /** The real date is unknown: `date` only sets the order and is not shown. */
  undated: z.boolean().default(false),
  tags: z.array(z.string()).default([]),
  /** Media key (R2) or absolute/root-relative URL; resolved through src/lib/media.ts. */
  cover: z.string().min(1),
  /** `light` puts dark text over a bright cover, such as a drawing on paper. */
  coverTone: z.enum(['dark', 'light']).default('dark'),
  summary: z.string(),
  publish: z.boolean().default(true),
  featured: z.boolean().default(false),
  lang: z.enum(['ko', 'en']).optional(),
  /** Set by scripts/sync-obsidian.ts; such files are regenerated on every sync. */
  source: z.enum(['obsidian']).optional(),
};

export const writingSchema = z.object({
  type: z.literal('writing'),
  ...base,
  readingTime: z.number().positive().optional(),
});

export const artSchema = z.object({
  type: z.literal('art'),
  ...base,
  images: z.array(z.string()).default([]),
  medium: z.string().optional(),
});

export const musicSchema = z.object({
  type: z.literal('music'),
  ...base,
  /** Self-hosted original audio only. DJ mixes with others' tracks → mixcloudUrl. */
  audio: z.string().optional(),
  mixcloudUrl: z.url().optional(),
  /** Seconds. */
  duration: z.number().positive().optional(),
  /** URL/key of precomputed waveform peaks JSON (number[] or { data: number[] }). */
  peaks: z.string().optional(),
  /** URL/key of the beat, notes and spectrum JSON made by scripts/analyze-song.py. */
  score: z.string().optional(),
  /** What it was made with. */
  tools: z.array(z.string()).optional(),
});

export const paperSchema = z.object({
  type: z.literal('paper'),
  ...base,
  pdf: z.string().optional(),
  bibtex: z.string().optional(),
  arxiv: z.string().optional(),
  venue: z.string().optional(),
  authors: z.array(z.string()).default([]),
});

export const projectSchema = z.object({
  type: z.literal('project'),
  ...base,
  status: z.enum(['idea', 'building', 'live', 'archived']).optional(),
  links: z.array(link).default([]),
  stack: z.array(z.string()).default([]),
});

export const workSchema = z
  .discriminatedUnion('type', [writingSchema, artSchema, musicSchema, paperSchema, projectSchema])
  .superRefine((data, ctx) => {
    if (data.type === 'music' && !data.audio && !data.mixcloudUrl) {
      ctx.addIssue({ code: 'custom', message: 'music needs `audio` or `mixcloudUrl`' });
    }
  });

export type WorkData = z.output<typeof workSchema>;

/** Things made by others that I like. No pages of their own, and never self-hosted audio. */
export const LIKE_KINDS = ['quote', 'painting', 'film', 'music', 'book'] as const;

export const likeSchema = z.object({
  kind: z.enum(LIKE_KINDS),
  title: z.string().min(1),
  creator: z.string().min(1),
  year: z.number().int().optional(),
  /** Why I like it, in my own words. */
  note: z.string().optional(),
  /** A short excerpt. */
  quote: z.string().optional(),
  quoteLang: z.string().optional(),
  /** The whole piece and a translation: only if the rights have expired or are mine. */
  text: z.string().optional(),
  translation: z.string().optional(),
  /** Where to watch, listen or read. */
  url: z.url().optional(),
  /** Only pictures that are free to use. */
  image: z.string().optional(),
  /** Width / height; pictures side by side share one height. */
  imageRatio: z.number().positive().default(1),
  /** Colours from top to bottom, drawn as tiles when there is no image. */
  palette: z.array(z.string()).default([]),
  /** Slug of a work of mine that came out of it. */
  work: z.string().optional(),
  publish: z.boolean().default(true),
});

export type LikeData = z.output<typeof likeSchema>;
