/**
 * Copy notes with `publish: true` from the Obsidian vault into src/content/works/.
 *
 *   OBSIDIAN_VAULT_PATH=/path/to/spark-vault pnpm sync:obsidian [--dry-run]
 *
 * - Files written here carry `source: obsidian`; every run deletes and rewrites them,
 *   so un-publishing a note removes it from the site. Hand-written works are never touched.
 * - Missing frontmatter is filled in: type=writing, title=filename, date=created/mtime,
 *   summary=first paragraph, cover=default cover for the type.
 * - [[wiki links]] become plain text. ![[embeds]] are dropped with a warning
 *   (upload the files to R2 and reference them by key instead).
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';

const TYPES = ['writing', 'art', 'music', 'paper', 'project'] as const;
const OUT_DIR = path.resolve('src/content/works');
const dryRun = process.argv.includes('--dry-run');

try {
  process.loadEnvFile?.('.env');
} catch {
  /* no .env */
}

const vault = process.env.OBSIDIAN_VAULT_PATH;
if (!vault) {
  console.error('Set OBSIDIAN_VAULT_PATH (in .env or the environment).');
  process.exit(1);
}

async function* walk(dir: string): AsyncGenerator<string> {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile() && entry.name.endsWith('.md')) yield full;
  }
}

const slugify = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

const toTags = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\s]+/) : [])
    .map((t) => String(t).replace(/^#/, '').trim())
    .filter(Boolean);

const toDate = (v: unknown, fallback: Date): string => {
  const d = v instanceof Date ? v : typeof v === 'string' ? new Date(v) : fallback;
  return (Number.isNaN(d.getTime()) ? fallback : d).toISOString().slice(0, 10);
};

function convertBody(body: string, file: string): string {
  const embeds = body.match(/!\[\[[^\]]+\]\]/g);
  if (embeds)
    console.warn(`  ⚠ ${path.basename(file)}: dropped ${embeds.length} embed(s): ${embeds.join(', ')}`);
  return body
    .replace(/!\[\[[^\]]+\]\]/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]#|]+)(#[^\]]*)?\]\]/g, '$1')
    .trim();
}

function firstParagraph(body: string): string {
  const para =
    body
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .find((p) => p && !/^(#|>|```|-|\*|\||!)/.test(p)) ?? '';
  const plain = para.replace(/[*_`[\]()]/g, '').replace(/\s+/g, ' ');
  return plain.length > 160 ? `${plain.slice(0, 157)}…` : plain;
}

async function removePreviouslySynced(): Promise<number> {
  let removed = 0;
  for (const name of await fs.readdir(OUT_DIR)) {
    if (!/\.mdx?$/.test(name)) continue;
    const full = path.join(OUT_DIR, name);
    const { data } = matter(await fs.readFile(full, 'utf8'));
    if (data.source === 'obsidian') {
      if (!dryRun) await fs.unlink(full);
      removed++;
    }
  }
  return removed;
}

async function main() {
  const removed = await removePreviouslySynced();
  const existing = new Set((await fs.readdir(OUT_DIR)).map((n) => n.replace(/\.mdx?$/, '')));
  const written = new Set<string>();

  for await (const file of walk(vault!)) {
    const raw = await fs.readFile(file, 'utf8');
    const { data, content } = matter(raw);
    if (data.publish !== true) continue;

    const stat = await fs.stat(file);
    const name = path.basename(file, '.md');
    const slug = slugify(typeof data.slug === 'string' ? data.slug : name);
    const type = TYPES.includes(data.type) ? (data.type as (typeof TYPES)[number]) : 'writing';

    if (!slug || (TYPES as readonly string[]).includes(slug)) {
      console.warn(`  ⚠ skip ${name}: invalid slug "${slug}" (set \`slug:\` in frontmatter)`);
      continue;
    }
    if (existing.has(slug) || written.has(slug)) {
      console.warn(`  ⚠ skip ${name}: slug "${slug}" already used`);
      continue;
    }

    const body = convertBody(content, file);
    const { publish: _p, slug: _s, created, aliases: _a, cssclasses: _c, ...rest } = data;
    const frontmatter = {
      ...rest,
      type,
      title: data.title ?? name,
      date: toDate(data.date ?? created, stat.birthtime),
      tags: toTags(data.tags),
      cover: data.cover ?? `/covers/default-${type}.svg`,
      summary: data.summary ?? data.description ?? firstParagraph(body),
      publish: true,
      source: 'obsidian',
    };

    const out = matter.stringify(`${body}\n`, frontmatter);
    if (!dryRun) await fs.writeFile(path.join(OUT_DIR, `${slug}.md`), out);
    written.add(slug);
    console.log(`  ✓ ${path.relative(vault!, file)} → works/${slug}.md`);
  }

  console.log(
    `${dryRun ? '[dry run] ' : ''}synced ${written.size} note(s), removed ${removed} previously synced file(s).`,
  );
}

await main();
