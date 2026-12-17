/**
 * @jest-environment node
 */
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { LEGAL_SLUGS } from '@/features/legal/lib/pages';
import type { LegalPage, LegalSpan } from '@/features/legal/lib/types';
import { LEGAL_PAGES } from '@/features/legal/pages.generated';
import { LEGAL_URLS } from '@/lib/links';

import {
  PAGE_SLUGS,
  parseLegalMarkdown,
  renderPageHtml,
  staleOutputs,
} from '../../scripts/legal-pages';

// The legal pages built into the app and written for the website (the human's request,
// 2026-12-17): docs/legal/*.md → src/features/legal/pages.generated.ts and docs/legal/site/*.html.

const page = (body: string, meta = 'title: Sample\ndescription: A sample page.') =>
  `---\n${meta}\n---\n\n${body}\n`;

describe('parseLegalMarkdown', () => {
  it('reads the front matter, the summary, sections, paragraphs and lists', () => {
    const parsed = parseLegalMarkdown(
      'privacy',
      page(
        [
          '> In short, we **keep little**.',
          '',
          'Opening words',
          'on two lines.',
          '',
          '## What we collect',
          '',
          '### Your account',
          '- Your name',
          '- Your email,',
          '  on two lines',
          '',
          '## What we collect',
        ].join('\n'),
        'title: Privacy Policy\ndescription: What we collect.\neffective: [[date to be confirmed]]',
      ),
    );
    expect(parsed).toEqual({
      slug: 'privacy',
      title: 'Privacy Policy',
      description: 'What we collect.',
      effective: [{ text: 'date to be confirmed', gap: true }],
      summary: [{ text: 'In short, we ' }, { text: 'keep little', strong: true }, { text: '.' }],
      blocks: [
        { type: 'paragraph', spans: [{ text: 'Opening words on two lines.' }] },
        { type: 'heading', level: 2, id: 'what-we-collect', text: 'What we collect' },
        { type: 'heading', level: 3, id: 'your-account', text: 'Your account' },
        {
          type: 'list',
          items: [[{ text: 'Your name' }], [{ text: 'Your email, on two lines' }]],
        },
        // The same heading twice still gets a unique anchor.
        { type: 'heading', level: 2, id: 'what-we-collect-2', text: 'What we collect' },
      ],
    });
  });

  it('reads links to pages, https and email, and the ministry’s gaps', () => {
    const parsed = parseLegalMarkdown(
      'terms',
      page(
        '## Contact\nSee [Privacy](privacy), [Adobe](https://www.adobe.com/privacy.html), ' +
          '[email us](mailto:support@grow365.net) or write to [[postal address to be confirmed]].',
      ),
    );
    expect(parsed.blocks[1]).toEqual({
      type: 'paragraph',
      spans: [
        { text: 'See ' },
        { text: 'Privacy', href: 'privacy' },
        { text: ', ' },
        { text: 'Adobe', href: 'https://www.adobe.com/privacy.html' },
        { text: ', ' },
        { text: 'email us', href: 'mailto:support@grow365.net' },
        { text: ' or write to ' },
        { text: 'postal address to be confirmed', gap: true },
        { text: '.' },
      ],
    });
    expect(parsed.effective).toBeNull();
    expect(parsed.summary).toBeNull();
  });

  it.each([
    ['a missing title', page('## A', 'description: x')],
    ['a missing description', page('## A', 'title: x')],
    ['an unknown front matter line', page('## A', 'title: x\ndescription: y\nauthor: z')],
    ['no front matter', '## A\nText'],
    ['no ## section', page('Just words.')],
    ['a # heading', page('# Title\n## A')],
    ['a link to an unknown page', page('## A\nSee [it](pricing).')],
    ['a plain http link', page('## A\nSee [it](http://example.com).')],
    ['an unclosed bold', page('## A\nThis is **bold.')],
    ['an unclosed gap', page('## A\nThis is [[a gap.')],
    ['a summary after the text', page('## A\n\n> Late summary.')],
  ])('refuses %s', (_name, source) => {
    expect(() => parseLegalMarkdown('sample', source)).toThrow(/docs\/legal\/sample\.md/);
  });
});

describe('renderPageHtml', () => {
  const sample = parseLegalMarkdown(
    'terms',
    page(
      '> Short <b>.\n\n## One\nSee [Privacy](privacy), **bold** and [[legal name to be confirmed]].\n- A & B',
      'title: Terms of Use\ndescription: The "terms".\neffective: [[date to be confirmed]]',
    ),
  );
  const html = renderPageHtml(sample, [sample]);

  it('is a standalone page with the title, description and the effective date', () => {
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<title>Terms of Use | Grow365</title>');
    expect(html).toContain('<meta name="description" content="The &quot;terms&quot;.">');
    expect(html).toContain(
      'Effective <mark class="gap" title="To be confirmed by the ministry">date to be confirmed</mark>',
    );
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
  });

  it('escapes text, links pages to their .html files, and marks the gaps', () => {
    expect(html).toContain('Short &lt;b&gt;.');
    expect(html).toContain('<a href="privacy.html">Privacy</a>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<li>A &amp; B</li>');
    expect(html).toContain('<h2 id="one">One</h2>');
  });

  it('lists "On this page" only for pages with five sections or more', () => {
    expect(html).not.toContain('On this page');
    const long = parseLegalMarkdown('privacy', page('## A\n## B\n## C\n## D\n## E'));
    expect(renderPageHtml(long, [long])).toContain('<li><a href="#e">E</a></li>');
  });
});

describe('the pages as written', () => {
  const read = (slug: string) =>
    readFileSync(join(__dirname, '../../docs/legal', `${slug}.md`), 'utf8');
  const pages = PAGE_SLUGS.map((slug) => parseLegalMarkdown(slug, read(slug)));
  const text = (spans: LegalSpan[] | null) => (spans ?? []).map((span) => span.text).join('');
  const plain = (item: LegalPage) =>
    [
      text(item.summary),
      ...item.blocks.map((block) =>
        block.type === 'heading'
          ? block.text
          : block.type === 'paragraph'
            ? text(block.spans)
            : block.items.map(text).join('\n'),
      ),
    ].join('\n');
  const byslug = Object.fromEntries(pages.map((item) => [item.slug, plain(item)]));

  it('are the same five pages, in the same order, as the app and the website addresses', () => {
    expect(PAGE_SLUGS).toEqual(LEGAL_SLUGS);
    expect(LEGAL_PAGES.map((item) => item.slug)).toEqual(LEGAL_SLUGS);
    expect(Object.values(LEGAL_URLS).map((url) => url.split('/').pop())).toEqual([...LEGAL_SLUGS]);
  });

  it('are built: the app’s module and the website pages match the Markdown', () => {
    // Fails until `npm run legal:build` is run after editing docs/legal/*.md.
    expect(staleOutputs()).toEqual([]);
  });

  it('mark only the gaps the ministry has to fill in', () => {
    const gaps = new Set<string>();
    for (const item of pages) {
      const spans = [
        ...(item.effective ?? []),
        ...(item.summary ?? []),
        ...item.blocks.flatMap((block) =>
          block.type === 'paragraph'
            ? block.spans
            : block.type === 'list'
              ? block.items.flat()
              : [],
        ),
      ];
      for (const span of spans) if (span.gap) gaps.add(span.text);
    }
    expect([...gaps].sort()).toEqual([
      'date to be confirmed',
      'governing law to be confirmed',
      'legal name to be confirmed',
      'postal address to be confirmed',
    ]);
  });

  // What the app does today (SPEC R5, R6, R10; D16, D18, D19). Change these with the app.
  it.each([
    ['privacy', '13 and older'],
    ['privacy', 'Everything is deleted 30 days later'],
    ['privacy', '7 days before it’s deleted'],
    ['privacy', 'Sentry'],
    ['privacy', 'Brevo'],
    ['privacy', 'Supabase'],
    ['privacy', 'Adobe Express'],
    ['privacy', 'privacy-enhanced mode'],
    ['privacy', 'longest-standing admin'],
    ['terms', 'zero tolerance for objectionable content and abusive users'],
    ['terms', 'within 24 hours'],
    ['terms', 'A closed account is deleted after 30 days'],
    ['support', 'We reply within a week.'],
    ['faq', 'One person can own up to 5 groups.'],
    ['faq', 'Nobody. When you tap I prayed'],
    ['support', 'Never send us your password.'],
    ['support', 'see Frequently asked questions'],
    ['delete-account', 'Close my account'],
    ['delete-account', 'Delete everything now'],
    ['child-safety', 'NCMEC'],
  ])('%s says “%s”', (slug, words) => {
    expect(byslug[slug]).toContain(words);
  });

  it('give the support address everywhere they name one', () => {
    for (const item of pages) expect(plain(item)).not.toMatch(/[\w.]+@(?!grow365\.net)[\w.]+/);
  });
});
