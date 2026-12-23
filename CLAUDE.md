# CLAUDE.md — Personal Homepage (→ future multi-tenant site builder)

## Project goal

A visually striking personal homepage showing all my work: writing, drawings,
music/mixes, papers, and startup projects.

Phase 1 (now): personal static site at ian.shukream.com.
Phase 2 (later, if there is demand): multi-tenant paid site builder on Cloudflare
Workers (Wix-style) under the name mosaik (mosaik.ink, not yet purchased).
Everything in Phase 1 must be written so it can be reused in Phase 2.

## Stack (Phase 1)

- Astro 7, TypeScript strict. Node >= 22.23.4 (.nvmrc = 24).
- TypeScript pinned to 6.x: astro check and typescript-eslint don't support TS 7 yet.
- Content Collections for all content
- React islands only where needed (3D hero, audio player)
- React Three Fiber for the hero scene; GSAP ScrollTrigger + Lenis for scroll
- View Transitions for page transitions
- wavesurfer.js for audio waveform player
- Media in Cloudflare R2 (never commit large media to git)
- Deploy: Cloudflare Workers Static Assets (wrangler.jsonc), built by Workers Builds on git push.
  Pages is not used. Astro builds `format: 'file'` so /works/x is served without a redirect.

## Content model (single schema for all works)

src/content/works/<slug>.md(x) with frontmatter:

- type: writing | art | music | paper | project (required)
- title, date, tags[], cover, summary (required)
- type-specific (optional, validated per type with zod discriminated union):
  - writing: readingTime
  - art: images[] (R2 URLs), medium
  - music: audio (R2 URL) | mixcloudUrl, duration, peaks (precomputed JSON URL)
  - paper: pdf, bibtex, arxiv, venue, authors[]
  - project: status, links[], stack[]
- publish: boolean, featured: boolean, lang: ko | en

src/content/likes/<slug>.md: kind (quote | painting | film | music | book), title, creator, and
optionally year, note, quote, text + translation, url, image + imageRatio, palette[], work (slug of a related work).

Rules:

- Likes: link to music and films, never host them. Images and full texts only if free to use; otherwise
  a short, credited quote.
- `undated: true` when a work's real date is unknown: `date` then only sets the order.
- DJ mixes containing others' tracks: mixcloudUrl only, never self-host.
- Writing is synced from my Obsidian vault (spark-vault); only notes with
  `publish: true` are copied. Sync script lives in scripts/sync-obsidian.ts.
  Synced files carry `source: obsidian` and are regenerated on every sync;
  never hand-edit them (edit the note in the vault instead).

## Pages

Only / is live (plus 404). The other pages are kept but not built: Astro skips src/pages/_*, and
public/.assetsignore keeps their media off the site. To bring one back, drop the `_`, remove its line
from .assetsignore and pass `nav={navItems(lang)}` to ScorePlayer in src/pages/index.astro.

- / the newest song (a music work with `audio`) as an instrument sheet drawn from its `score` JSON;
  plays its own sound, so the persistent player is off there
- /works two panels: mosaic of the current cover on the left, one full-panel cover per work on the right
  (latest 12, scroll-snap). Mobile: each cover with a label under it (title, type, year, →),
  mosaic behind a button in the bottom bar
- /works/[type] one cover panel per work of that type; the mosaic follows the one in view
- /works/[slug] title and facts per type on the left; cover, text and next work on the right
  Both are served by src/pages/works/[id].astro; a slug equal to a type name fails the build.
- /likes things made by others (quotes, paintings, films, music, books): text-led cards, no detail pages
- /about

Menu: song (home) / made (/works) / loved / about. The type lists are reached from a work's page, not the menu.

## UX requirements

- Persistent bottom audio player across navigation (`transition:persist`)
- Card → detail page morph via View Transitions
- Mobile / prefers-reduced-motion: replace 3D with static image, disable heavy motion
- Lighthouse performance ≥ 90 on mobile

## Architecture rules (for Phase 2 reuse)

- Keep data access behind src/lib/content/ (getWorks, getWork, getWorksByType).
  Phase 1 reads Content Collections; Phase 2 will swap to Postgres (JSONB for
  type-specific fields) without changing components.
- Components must not import content directly; they take typed props only.
- Theme = design tokens (CSS variables in src/themes/<name>/tokens.css) +
  component set. No hard-coded colors/fonts in components.
- Media URLs always go through src/lib/media.ts (R2 base URL from env).
- No site-specific values hard-coded; put them in site.config.ts
  (name, domain, social links, theme). Phase 2 will load this per tenant.

## Where things live

- site.config.ts site-specific values (Phase 2: per tenant)
- src/lib/content/schema.ts zod schema shared by Content Collections and (later) Postgres
- src/lib/content/index.ts getWorks / getWork / getWorksByType / getWorkBody / getLikes
- src/lib/media.ts mediaUrl(): R2 key → URL (PUBLIC_MEDIA_BASE_URL)
- src/lib/player.ts Track type + trackFromWork(); play via data-play attribute
- src/lib/i18n.ts ko/en strings
- src/components/player/ScorePlayer.astro + src/scripts/score-player.ts, song.ts one-song instrument
  sheet (home). `python3 scripts/analyze-song.py song.mp3 song.score.json` makes its data
- src/themes/<name>/tokens.css design tokens; selected by siteConfig.theme
- src/components/home/ + src/scripts/home.ts, mosaic.ts two-panel list of works (/works)
- src/layouts/PanelLayout.astro + src/scripts/page.ts two-panel frame of every other page
- src/components/panel/ parts both share (side panel, nav, mosaic canvas, mobile menu bar)
- src/scripts/scheme.ts light/dark switch (data-scheme on <html>)
- src/scripts/motion.ts lazy-loads GSAP + Lenis on desktop only
- src/components/hero/ HeroCanvas lazy-loads the R3F scene on desktop only

## Phase 2 notes (do not build yet, but don't block)

- One Workers app serves all tenants; tenant resolved from Host header.
- Tenant subdomains on a separate domain (e.g. *.mosaik.site), registered in
  Public Suffix List. Dashboard on main domain (mosaik.ink).
- User-owned domains via Cloudflare for SaaS Custom Hostnames (CNAME to
  connect.<domain>). Wrap domain/SSL logic in one module (src/lib/domains/) so
  it can be swapped for self-hosted Caddy on-demand TLS.
- Media must stay in R2/Images/Stream (Cloudflare ToS).
- Edge cache per page; purge on content update.
- Billing: Stripe + Toss Payments. Custom domains = paid plans only.

## Commands

- pnpm dev / pnpm build
- pnpm preview — build + wrangler dev (serves dist/ like production)
- pnpm deploy — build + wrangler deploy (manual; normally Workers Builds does this)
- pnpm sync:obsidian — copy publishable notes from vault (OBSIDIAN_VAULT_PATH in .env)
- pnpm check — astro check + type check
- pnpm lint / pnpm format

## Conventions

- pnpm, ESLint + Prettier, small focused commits
- Korean and English content both supported (i18n-ready strings)
- Ask before adding new dependencies over ~50KB gzipped
