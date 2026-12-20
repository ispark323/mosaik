# mosaik — phase 1 (ian.shukream.com)

Personal works site: writing, art, music/mixes, papers, projects on one color-coded timeline.
Built so the content model, components and themes carry over to the multi-tenant phase 2.
See `CLAUDE.md` for the architecture rules.

## Setup

```bash
nvm install 24 && nvm use   # Astro 7 needs Node >= 22.23.4
pnpm install
cp .env.example .env        # set OBSIDIAN_VAULT_PATH, PUBLIC_MEDIA_BASE_URL
pnpm dev
```

| Command                          |                                                                     |
| -------------------------------- | ------------------------------------------------------------------- |
| `pnpm dev` / `build` / `preview` | Astro                                                               |
| `pnpm check`                     | astro check (types in .astro + .ts)                                 |
| `pnpm lint` / `pnpm format`      | ESLint / Prettier                                                   |
| `pnpm sync:obsidian [--dry-run]` | copy `publish: true` notes from the vault into `src/content/works/` |

## Adding work

One markdown file per work in `src/content/works/<slug>.md`. Common frontmatter:

```yaml
type: writing | art | music | paper | project
title: …
date: 2026-12-21
tags: [a, b]
cover: art/night-garden/cover.jpg # R2 key, or /path in public/, or https://…
summary: One line for cards and meta description
featured: true # spans two columns on the home grid
publish: true
```

Type-specific fields are in `src/lib/content/schema.ts`. DJ mixes that contain other people's
tracks use `mixcloudUrl` only — never upload them.

Files whose names start with `_` are ignored. The `sample` works and `public/samples/` are placeholders: delete them.

## Media (Cloudflare R2)

Large media never goes in git. Upload to an R2 bucket with a public custom domain
(e.g. `media.ian.shukream.com`) and set `PUBLIC_MEDIA_BASE_URL` to it; frontmatter then uses
object keys like `music/first-loop.mp3`. Waveform peaks can be precomputed as a JSON array and
referenced via `peaks:` so the player draws instantly.

## Deploy (Cloudflare Workers)

The site is a static build served by Workers Static Assets (`wrangler.jsonc`, no Worker script yet).

1. Cloudflare dashboard → Workers & Pages → Create → **Import a repository** → `ispark323/mosaik`.
2. Build command `pnpm build`, deploy command `npx wrangler deploy`.
   Build variables: `NODE_VERSION=24`, `PUBLIC_MEDIA_BASE_URL=https://media.ian.shukream.com` (once R2 exists).
3. Every push to `main` deploys; other branches get preview URLs. First it lives on `mosaik.<account>.workers.dev`.
4. After shukream.com's DNS is on Cloudflare, uncomment the `routes` custom domain in `wrangler.jsonc`.

Local check of the production setup: `pnpm preview` (wrangler dev on :8787).
