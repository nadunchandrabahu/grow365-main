#!/usr/bin/env node
// `npm run legal:build`: turns the legal pages in docs/legal/*.md into
//   1. src/features/legal/pages.generated.ts, the pages built into the app (Profile, sign-up), and
//   2. docs/legal/site/*.html, standalone pages for the ministry's website.
// `npm run legal:build -- --check` changes nothing and fails when either is out of date (a Jest
// test runs the same check). Plain CommonJS so it runs with Node directly; types are in
// legal-pages.d.ts.
//
// The Markdown is a small, strict subset, so a typo fails the build instead of showing up in
// the app:
//   front matter   --- / title: / description: / effective: (optional) / ---
//   > text         the summary box, once, before anything else
//   ## Heading     a section (listed under "On this page"); ### Heading, a sub-heading
//   - item         a bulleted list (continuation lines indented by two spaces)
//   **bold**  [text](privacy | https://… | mailto:…)  [[gap to be confirmed]]

const fs = require('node:fs');
const path = require('node:path');

/** Every page, in the order the app and the website list them. */
const PAGE_SLUGS = ['privacy', 'terms', 'faq', 'support', 'delete-account', 'child-safety'];

/** Pages with at least this many sections get an "On this page" list. */
const CONTENTS_MIN_SECTIONS = 5;

const ROOT = path.join(__dirname, '..');
const SOURCE_DIR = path.join(ROOT, 'docs', 'legal');
const SITE_DIR = path.join(SOURCE_DIR, 'site');
const MODULE_PATH = path.join(ROOT, 'src', 'features', 'legal', 'pages.generated.ts');

/**
 * @typedef {{ text: string, strong?: true, gap?: true, href?: string }} Span
 * @typedef {{ type: 'heading', level: 2 | 3, id: string, text: string }
 *   | { type: 'paragraph', spans: Span[] }
 *   | { type: 'list', items: Span[][] }} Block
 * @typedef {{ slug: string, title: string, description: string, effective: Span[] | null,
 *   summary: Span[] | null, blocks: Block[] }} LegalPage
 */

/** @param {string} slug @param {string} message */
function fail(slug, message) {
  throw new Error(`docs/legal/${slug}.md: ${message}`);
}

/** @param {string} slug @param {string} href */
function checkHref(slug, href) {
  if (PAGE_SLUGS.includes(href)) return href;
  if (/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(href)) return href;
  if (/^mailto:[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(href)) return href;
  return fail(slug, `link "${href}" isn't a page (${PAGE_SLUGS.join(', ')}), https or mailto`);
}

const INLINE = /\*\*(.+?)\*\*|\[\[(.+?)\]\]|\[([^\]]+)\]\(([^)\s]+)\)/g;

/**
 * Bold, gaps and links in one line of text.
 * @param {string} slug @param {string} text @returns {Span[]}
 */
function parseInline(slug, text) {
  /** @type {Span[]} */
  const spans = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const index = match.index ?? 0;
    if (index > last) spans.push({ text: text.slice(last, index) });
    const [, strong, gap, label, href] = match;
    if (strong !== undefined) spans.push({ text: strong, strong: true });
    else if (gap !== undefined) spans.push({ text: gap, gap: true });
    else spans.push({ text: label, href: checkHref(slug, href) });
    last = index + match[0].length;
  }
  if (last < text.length) spans.push({ text: text.slice(last) });
  for (const span of spans) {
    if (/\*\*|\[\[|\]\]/.test(span.text)) fail(slug, `unclosed ** or [[ in "${text}"`);
  }
  return spans;
}

/** "How long we keep it" → "how-long-we-keep-it". @param {string} text */
function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * @param {string} slug @param {string} source @returns {LegalPage}
 */
function parseLegalMarkdown(slug, source) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== '---') fail(slug, 'must start with front matter (---)');
  const end = lines.indexOf('---', 1);
  if (end < 0) fail(slug, 'front matter is not closed (---)');
  /** @type {Record<string, string>} */
  const meta = {};
  for (const line of lines.slice(1, end)) {
    const found = /^(title|description|effective):\s*(.+)$/.exec(line);
    if (!found) fail(slug, `unknown front matter line "${line}"`);
    meta[found[1]] = found[2].trim();
  }
  if (!meta.title) fail(slug, 'front matter needs a title');
  if (!meta.description) fail(slug, 'front matter needs a description');

  /** @type {Block[]} */
  const blocks = [];
  /** @type {Span[] | null} */
  let summary = null;
  /** @type {string[]} */
  let paragraph = [];
  /** @type {string[] | null} */
  let list = null;
  /** @type {string[] | null} */
  let quote = null;
  const ids = new Set();

  const flush = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: 'paragraph', spans: parseInline(slug, paragraph.join(' ')) });
      paragraph = [];
    }
    if (list !== null) {
      blocks.push({ type: 'list', items: list.map((item) => parseInline(slug, item)) });
      list = null;
    }
    if (quote !== null) {
      if (summary !== null || blocks.length > 0) {
        fail(slug, 'the > summary must come once, before everything else');
      }
      summary = parseInline(slug, quote.join(' '));
      quote = null;
    }
  };

  for (const raw of lines.slice(end + 1)) {
    const line = raw.trimEnd();
    if (line === '') {
      flush();
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length;
      if (level !== 2 && level !== 3) fail(slug, `use ## or ### for headings ("${line}")`);
      const text = heading[2].trim();
      let id = slugify(text);
      for (let n = 2; ids.has(id); n += 1) id = `${slugify(text)}-${n}`;
      ids.add(id);
      blocks.push({ type: 'heading', level: /** @type {2 | 3} */ (level), id, text });
      continue;
    }
    if (line.startsWith('> ')) {
      if (paragraph.length > 0 || list !== null) flush();
      quote = [...(quote ?? []), line.slice(2).trim()];
      continue;
    }
    if (line.startsWith('- ')) {
      if (paragraph.length > 0 || quote !== null) flush();
      list = [...(list ?? []), line.slice(2).trim()];
      continue;
    }
    if (list !== null && raw.startsWith('  ')) {
      list[list.length - 1] += ` ${line.trim()}`;
      continue;
    }
    if (list !== null || quote !== null) flush();
    paragraph.push(line.trim());
  }
  flush();

  if (!blocks.some((block) => block.type === 'heading' && block.level === 2)) {
    fail(slug, 'needs at least one ## section');
  }
  return {
    slug,
    title: meta.title,
    description: meta.description,
    effective: meta.effective ? parseInline(slug, meta.effective) : null,
    summary,
    blocks,
  };
}

/** The ## sections, for "On this page". @param {LegalPage} page */
function sections(page) {
  /** @type {{ id: string, text: string }[]} */
  const found = [];
  for (const block of page.blocks) {
    if (block.type === 'heading' && block.level === 2) found.push({ id: block.id, text: block.text });
  }
  return found;
}

// HTML for the website ---------------------------------------------------------------------------

/** @param {string} text */
function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** @param {Span[]} spans */
function spansHtml(spans) {
  return spans
    .map((span) => {
      const text = escapeHtml(span.text);
      if (span.strong) return `<strong>${text}</strong>`;
      if (span.gap) return `<mark class="gap" title="To be confirmed by the ministry">${text}</mark>`;
      if (span.href !== undefined) {
        const href = PAGE_SLUGS.includes(span.href) ? `${span.href}.html` : span.href;
        return `<a href="${escapeHtml(href)}">${text}</a>`;
      }
      return text;
    })
    .join('');
}

const STYLES = `
:root {
  color-scheme: light dark;
  --paper: #F5F0E6;
  --card: #FFFFFF;
  --ink: #1A1A1A;
  --muted: #555555;
  --heading: #004080;
  --link: #004080;
  --band: #004080;
  --on-band: #FFFFFF;
  --accent: #F7971C;
  --rule: #C8C8C8;
  --gap: rgba(247, 151, 28, 0.2);
}
@media (prefers-color-scheme: dark) {
  :root {
    --paper: #0A1A2F;
    --card: #13294A;
    --ink: #F5F0E6;
    --muted: #B8C2D0;
    --heading: #F5F0E6;
    --link: #8CC4FF;
    --band: #13294A;
    --on-band: #F5F0E6;
    --rule: #2A3F5F;
    --gap: rgba(247, 151, 28, 0.28);
  }
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  background: var(--paper);
  color: var(--ink);
  font: 400 1.0625rem/1.65 Lexend, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
}
a { color: var(--link); text-underline-offset: 0.18em; }
a:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
.wrap { max-width: 42rem; margin: 0 auto; padding: 0 1.25rem; }
.band { background: var(--band); color: var(--on-band); padding: 1.25rem 0 2.75rem; }
.band a { color: var(--on-band); }
.brand { font-weight: 600; font-size: 1.125rem; text-decoration: none; }
.pages { display: flex; flex-wrap: wrap; gap: 0.25rem 1.25rem; margin: 1.5rem 0 0; padding: 0; list-style: none; font-size: 0.9375rem; }
.pages a { text-decoration: none; opacity: 0.85; padding: 0.25rem 0; display: inline-block; }
.pages a:hover { opacity: 1; text-decoration: underline; }
.pages a[aria-current="page"] { opacity: 1; box-shadow: inset 0 -3px 0 var(--accent); }
h1 { font-weight: 600; font-size: clamp(2rem, 6vw, 2.75rem); line-height: 1.15; margin: 2.25rem 0 0.75rem; letter-spacing: -0.01em; }
.effective { margin: 0; opacity: 0.85; font-size: 0.9375rem; }
main { padding: 0 0 4rem; }
.summary {
  background: var(--card);
  border-left: 5px solid var(--accent);
  border-radius: 0 12px 12px 0;
  margin: -1.75rem 0 2rem;
  padding: 1.25rem 1.5rem;
  font-size: 1.125rem;
  line-height: 1.6;
  box-shadow: 0 1px 0 var(--rule);
}
.summary p { margin: 0; }
.contents { margin: 0 0 2.5rem; padding: 1.25rem 0; border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule); }
.contents h2 { font-size: 1rem; margin: 0 0 0.5rem; color: var(--muted); font-weight: 500; }
.contents ul { margin: 0; padding: 0; list-style: none; columns: 2 15rem; column-gap: 2rem; }
.contents li { margin: 0; padding: 0.2rem 0; break-inside: avoid; }
section h2, main > h2 { color: var(--heading); font-weight: 600; font-size: 1.5rem; line-height: 1.3; margin: 2.75rem 0 0.75rem; scroll-margin-top: 1rem; }
h3 { color: var(--heading); font-weight: 500; font-size: 1.1875rem; line-height: 1.4; margin: 1.75rem 0 0.5rem; }
p { margin: 0 0 1rem; }
ul { margin: 0 0 1rem; padding-left: 1.25rem; }
li { margin: 0 0 0.5rem; }
li::marker { color: var(--accent); }
strong { font-weight: 600; }
mark.gap { background: var(--gap); color: inherit; border-bottom: 2px dashed var(--accent); border-radius: 3px; padding: 0 0.2em; }
.band mark.gap { color: var(--on-band); background: rgba(255, 255, 255, 0.16); }
footer { border-top: 1px solid var(--rule); padding: 2rem 0 3rem; color: var(--muted); font-size: 0.9375rem; }
footer ul { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 0.25rem 1.25rem; margin: 0 0 1rem; }
@media print {
  .band { background: none; color: #000; padding: 0; }
  .band a, .band mark.gap { color: #000; }
  .pages, .contents, footer ul { display: none; }
  .summary { box-shadow: none; border: 1px solid #999; margin: 1rem 0; }
}
`.trim();

/**
 * One standalone page: everything inline except Lexend, which falls back to the system font.
 * @param {LegalPage} page @param {LegalPage[]} pages
 */
function renderPageHtml(page, pages) {
  const nav = pages
    .map((other) => {
      const current = other.slug === page.slug ? ' aria-current="page"' : '';
      return `<li><a href="${other.slug}.html"${current}>${escapeHtml(other.title)}</a></li>`;
    })
    .join('');
  const list = sections(page);
  const contents =
    list.length >= CONTENTS_MIN_SECTIONS
      ? `<nav class="contents" aria-labelledby="contents-title"><h2 id="contents-title">On this page</h2><ul>${list
          .map((item) => `<li><a href="#${item.id}">${escapeHtml(item.text)}</a></li>`)
          .join('')}</ul></nav>\n`
      : '';
  const body = page.blocks
    .map((block) => {
      if (block.type === 'heading') {
        return block.level === 2
          ? `<h2 id="${block.id}">${escapeHtml(block.text)}</h2>`
          : `<h3 id="${block.id}">${escapeHtml(block.text)}</h3>`;
      }
      if (block.type === 'paragraph') return `<p>${spansHtml(block.spans)}</p>`;
      return `<ul>${block.items.map((item) => `<li>${spansHtml(item)}</li>`).join('')}</ul>`;
    })
    .join('\n');
  const effective = page.effective
    ? `<p class="effective">Effective ${spansHtml(page.effective)}</p>`
    : '';
  const summary = page.summary
    ? `<aside class="summary" aria-label="In short"><p>${spansHtml(page.summary)}</p></aside>\n`
    : '';
  return `<!DOCTYPE html>
<!-- Generated by npm run legal:build from docs/legal/${page.slug}.md. Edit that file, not this one. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)} | Grow365</title>
<meta name="description" content="${escapeHtml(page.description)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lexend:wght@400;500;600&display=swap">
<style>
${STYLES}
</style>
</head>
<body>
<header class="band">
<div class="wrap">
<a class="brand" href="support.html">Grow365</a>
<nav aria-label="Grow365 policies"><ul class="pages">${nav}</ul></nav>
<h1>${escapeHtml(page.title)}</h1>
${effective}
</div>
</header>
<main class="wrap">
${summary}${contents}${body}
</main>
<footer class="wrap">
<ul>${pages
    .filter((other) => other.slug !== page.slug)
    .map((other) => `<li><a href="${other.slug}.html">${escapeHtml(other.title)}</a></li>`)
    .join('')}</ul>
<p>Questions? Email <a href="mailto:support@grow365.net">support@grow365.net</a>.</p>
</footer>
</body>
</html>
`;
}

// The app's module -------------------------------------------------------------------------------

/** @param {LegalPage[]} pages */
function renderModule(pages) {
  return `// Generated by \`npm run legal:build\` from docs/legal/*.md. Edit those files, not this one.
import type { LegalPage } from '@/features/legal/lib/types';

export const LEGAL_PAGES: readonly LegalPage[] = ${JSON.stringify(pages, null, 2)};
`;
}

/** Reads every page's Markdown and returns what the build writes, by path. */
function buildAll() {
  const pages = PAGE_SLUGS.map((slug) =>
    parseLegalMarkdown(slug, fs.readFileSync(path.join(SOURCE_DIR, `${slug}.md`), 'utf8')),
  );
  /** @type {Map<string, string>} */
  const outputs = new Map();
  outputs.set(MODULE_PATH, renderModule(pages));
  for (const page of pages) {
    outputs.set(path.join(SITE_DIR, `${page.slug}.html`), renderPageHtml(page, pages));
  }
  return outputs;
}

/** The generated files that differ from what's on disk (relative paths). */
function staleOutputs() {
  const stale = [];
  for (const [file, content] of buildAll()) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
    if (current !== content) stale.push(path.relative(ROOT, file).replace(/\\/g, '/'));
  }
  return stale;
}

function main() {
  if (process.argv.includes('--check')) {
    const stale = staleOutputs();
    if (stale.length > 0) {
      console.log(`Out of date (run npm run legal:build): ${stale.join(', ')}`);
      return 1;
    }
    console.log('Legal pages are up to date.');
    return 0;
  }
  fs.mkdirSync(SITE_DIR, { recursive: true });
  for (const [file, content] of buildAll()) fs.writeFileSync(file, content);
  console.log(`Wrote ${PAGE_SLUGS.length} pages to docs/legal/site and src/features/legal.`);
  return 0;
}

module.exports = {
  PAGE_SLUGS,
  CONTENTS_MIN_SECTIONS,
  parseLegalMarkdown,
  renderPageHtml,
  renderModule,
  staleOutputs,
  sections,
};

if (require.main === module) {
  process.exitCode = main();
}
