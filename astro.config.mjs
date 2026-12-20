// @ts-check
import { defineConfig, envField } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { siteConfig } from './site.config.ts';

export default defineConfig({
  site: siteConfig.url,
  integrations: [react(), mdx(), sitemap()],
  // /works/art → dist/works/art.html, so Workers assets serve it without a trailing-slash redirect.
  build: { format: 'file' },
  trailingSlash: 'never',
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
  env: {
    schema: {
      // e.g. https://media.ian.shukream.com (R2 custom domain). Unset → /media/<key> locally.
      PUBLIC_MEDIA_BASE_URL: envField.string({ context: 'client', access: 'public', optional: true }),
    },
  },
});
