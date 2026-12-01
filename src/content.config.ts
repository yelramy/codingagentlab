import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Notes are Markdown files in src/content/notes.
const posts = defineCollection({
  loader: glob({ base: './src/content', pattern: '*/*.md' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    // The file in bench/results whose table is shown under the text, without ".json".
    results: z.string().optional(),
  }),
});

export const collections = { posts };
