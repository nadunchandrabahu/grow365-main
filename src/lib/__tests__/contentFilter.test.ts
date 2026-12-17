import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  compileRules,
  extractHosts,
  filterHaystack,
  findBlockedTerm,
  foldText,
  maskTerm,
  termWords,
  type ContentRuleRow,
  type TermMatch,
} from '@/lib/contentFilter';

// The starter list exactly as the migration seeds it, so these tests check the app's copy of the
// filter against the words the server really uses (6.1ac). Same texts as content_filter.test.sql.
const MIGRATION = join(
  __dirname,
  '../../../supabase/migrations/20261216105004_content_filter.sql',
);

function seededRules(): ContentRuleRow[] {
  const sql = readFileSync(MIGRATION, 'utf8');
  const block = /insert into public\.blocked_terms \(term, match\) values\n([\s\S]*?)\non conflict/.exec(
    sql,
  );
  if (!block) throw new Error('blocked_terms seed not found in the migration');
  const rows: ContentRuleRow[] = [];
  for (const m of block[1].matchAll(/\('((?:[^']|'')*)', '(word|prefix|anywhere)'\)/g)) {
    rows.push({ term: m[1].replace(/''/g, "'"), match: m[2] as TermMatch });
  }
  // content_rules orders by term (the database's collation); any stable order finds a match.
  return rows;
}

const rules = compileRules(seededRules());

describe('the seeded list', () => {
  it('is loaded from the migration', () => {
    expect(rules.length).toBeGreaterThan(300);
    expect(rules.find((r) => r.term === 'fuck')?.match).toBe('anywhere');
    expect(rules.find((r) => r.term === 'g-spot')?.pattern).toBe('g spot');
  });

  it('leaves out words scripture and prayer requests need', () => {
    const terms = new Set(rules.map((r) => r.term));
    for (const word of ['ass', 'bastard', 'whore', 'cock', 'eunuch', 'sex', 'rape', 'penis']) {
      expect(terms.has(word)).toBe(false);
    }
  });
});

describe('findBlockedTerm', () => {
  const blocked: [string, string][] = [
    ['What the FUCK', 'fuck'],
    ['f.u.c.k this', 'fuck'],
    ['f u c k you', 'fuck'],
    ['F*ck', 'fck'],
    ['fuuuuck', 'fuck'],
    ['sh1t happens', 'shit'],
    ['this is shit!', 'shit'],
    ['a$$hole', 'asshole'],
    ['motherfucker', 'fuck'],
    ['ｆｕｃｋ', 'fuck'],
    ['fùck', 'fuck'],
    ['Bitches', 'bitch'],
    ['boooobs', 'boob'],
    ['kill yourself', 'kill yourself'],
    ['I will kill you', 'i will kill you'],
    ['🖕', '🖕'],
  ];
  it.each(blocked)('finds a term in %j', (text, term) => {
    // Several terms can match one text; the server names the first by its collation, so only
    // insist on the expected term being among those found.
    const found = findBlockedTerm(text, rules);
    expect(found).not.toBeNull();
    expect(findBlockedTerm(text, rules.filter((r) => r.term === term))).toBe(term);
  });

  const allowed = [
    'Hello friends, 1 John 3:16 says God so loved the world',
    'assassin in Scunthorpe',
    'Peter heard the cock crow',
    'the ass spoke to Balaam',
    'Niger and Nigeria',
    'shiitake and shittim wood',
    'I was raped as a child, please pray',
    'this cold will kill you',
    'xx love you xxx',
    'missionary position in Kenya',
    'class assignment',
    'cumulative',
    'bet on it',
    'the poker game',
    '',
    '   ',
  ];
  it.each(allowed)('allows %j', (text) => {
    expect(findBlockedTerm(text, rules)).toBeNull();
  });

  it('finds nothing without rules (offline: the server still checks)', () => {
    expect(findBlockedTerm('fuck', [])).toBeNull();
  });

  it('matches word terms with s or es added, and prefix terms at a word start only', () => {
    const own = compileRules([
      { term: 'darn', match: 'word' },
      { term: 'gobbledy', match: 'prefix' },
    ]);
    expect(findBlockedTerm('Darns!', own)).toBe('darn');
    expect(findBlockedTerm('darnes', own)).toBe('darn');
    expect(findBlockedTerm('darning socks', own)).toBeNull();
    expect(findBlockedTerm('pure gobbledygook', own)).toBe('gobbledy');
    expect(findBlockedTerm('xgobbledy', own)).toBeNull();
  });
});

describe('reading text', () => {
  it('folds width, case and accents', () => {
    expect(foldText('ＦùÇK')).toBe('fuck');
  });

  it('gives a term its words', () => {
    expect(termWords('  G-Spot! ')).toBe('g spot');
    expect(termWords('🖕')).toBe('');
  });

  it('joins runs of single letters and squeezes stretched letters', () => {
    const hay = filterHaystack('f u c k and fuuuck');
    expect(hay).toContain(' fuck ');
    expect(hay.startsWith(' ')).toBe(true);
    expect(hay.endsWith(' ')).toBe(true);
  });

  it('reads look-alikes only in words with a letter', () => {
    expect(filterHaystack('sh1t')).toContain(' shit ');
    expect(filterHaystack('3:16')).not.toContain(' e ');
  });
});

describe('extractHosts', () => {
  it('finds every site, without www.', () => {
    expect(extractHosts('see https://Sub.Example.co.uk/a and www.test.org, x dot com')).toEqual([
      'sub.example.co.uk',
      'test.org',
      'x.com',
    ]);
  });

  it('puts disguised dots back', () => {
    expect(extractHosts('pornhub[.]com')).toEqual(['pornhub.com']);
    expect(extractHosts('pornhub (dot) com')).toEqual(['pornhub.com']);
    expect(extractHosts('go to pornhub dot com')).toEqual(['pornhub.com']);
  });

  it('finds numeric addresses only after ://', () => {
    expect(extractHosts('http://192.168.1.1/x')).toEqual(['192.168.1.1']);
    expect(extractHosts('verse 3.16 and 1.2.3.4')).toEqual([]);
  });

  it('ignores email-free text without sites, and keeps at most 20', () => {
    expect(extractHosts('Romans 8:28, e.g. and i.e.')).toEqual([]);
    const many = Array.from({ length: 30 }, (_, i) => `s${i}.com`).join(' ');
    expect(extractHosts(many)).toHaveLength(20);
  });
});

describe('maskTerm', () => {
  it('keeps each word’s first letter', () => {
    expect(maskTerm('fuck')).toBe('f***');
    expect(maskTerm('kill yourself')).toBe('k*** y*******');
    expect(maskTerm('🖕')).toBe('*');
  });
});
