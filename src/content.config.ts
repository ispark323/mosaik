import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { workSchema } from './lib/content/schema';

export const collections = {
  works: defineCollection({
    loader: glob({ pattern: '**/[^_]*.{md,mdx}', base: './src/content/works' }),
    schema: workSchema,
  }),
};
