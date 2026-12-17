// 6.1ac: the app's copy of the server's content filter (migration 20261216105004_content_filter,
// SPEC R6). It reads text exactly as `private.filter_haystack` / `private.filter_hosts` do, so a
// draft the app accepts is one the server accepts, and the app can warn before Post. Keep the two
// in step: `contentFilter.test.ts` and `content_filter.test.sql` share their cases.
//
// Cost: a draft is at most 2,000 characters and the term list a few hundred entries, so one check
// is a handful of string scans (well under a millisecond on a phone). Screens run it on a deferred
// copy of the text, so typing never waits for it.

/** How a term matches (blocked_terms.match). */
export type TermMatch = 'word' | 'prefix' | 'anywhere';

/** A term as `content_rules` returns it. */
export type ContentRuleRow = { term: string; match: TermMatch };

/** A term ready to look for. */
export type ContentRule = ContentRuleRow & { pattern: string };

// Same pairs as the server's translate(): accented letters to their plain letter.
const ACCENTED = 'àáâãäåāăąçćčďđèéêëēėęěìíîïīįıłñńňòóôõöøōőřśšşťùúûüūůűųýÿžźż';
const PLAIN = 'aaaaaaaaacccddeeeeeeeeiiiiiiilnnnoooooooorssstuuuuuuuuyyzzz';
const ACCENT_MAP = new Map([...ACCENTED].map((c, i) => [c, PLAIN[i]]));

// Look-alikes read as letters in a word that has a letter: 0→o 1→i 3→e 4→a 5→s 7→t @→a $→s !→i.
const LEET_MAP = new Map([...'013457@$!'].map((c, i) => [c, 'oieastasi'[i]]));

function translate(text: string, map: Map<string, string>): string {
  let out = '';
  for (const c of text) out += map.get(c) ?? c;
  return out;
}

/** Compatibility forms folded, lower case, accents off (`private.filter_fold`). */
export function foldText(text: string): string {
  return translate(text.normalize('NFKC').toLowerCase(), ACCENT_MAP);
}

/** A term's words: folded, every run of anything but a–z and 0–9 one space (`filter_words`). */
export function termWords(text: string): string {
  return foldText(text).replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * The text as the filter reads it (`private.filter_haystack`): its words spelled three ways
 * (as written; look-alikes as letters; look-alikes as letters with anything else inside a word
 * dropped), runs of three or more one-letter words joined, and, when a letter repeats three or
 * more times, the text again with that run as one and as two letters. One string, a space around
 * every word.
 */
export function filterHaystack(text: string): string {
  const folded = foldText(text);
  const leet: string[] = [];
  const inside: string[] = [];
  for (const raw of folded.split(/\s+/)) {
    if (raw === '') continue;
    const token = /[a-z]/.test(raw) ? translate(raw, LEET_MAP) : raw;
    leet.push(token);
    inside.push(token.replace(/[^a-z0-9]+/g, ''));
  }
  const streams = [
    folded.replace(/[^a-z0-9]+/g, ' ').trim(),
    leet.join(' ').replace(/[^a-z0-9]+/g, ' ').trim(),
    inside.join(' ').replace(/ +/g, ' ').trim(),
  ];
  const joined: string[] = [];
  for (const stream of streams.slice(0, 2)) {
    let run = '';
    for (const token of `${stream} .`.split(' ')) {
      if (token.length === 1 && token !== '.') {
        run += token;
      } else {
        if (run.length >= 3) joined.push(run);
        run = '';
      }
    }
  }
  let hay = [...new Set([...streams, ...joined])].filter((s) => s !== '').join(' ');
  if (/([a-z])\1\1/.test(hay)) {
    hay = `${hay} ${hay.replace(/([a-z])\1\1+/g, '$1')} ${hay.replace(/([a-z])\1\1+/g, '$1$1')}`;
  }
  return ` ${hay} `;
}

/** Terms from `content_rules`, ready to look for, in the server's order. */
export function compileRules(rows: readonly ContentRuleRow[]): ContentRule[] {
  return rows.map((row) => ({ ...row, pattern: termWords(row.term) }));
}

/** The first blocked term in a text, or null (`private.find_blocked_term`). */
export function findBlockedTerm(text: string, rules: readonly ContentRule[]): string | null {
  if (!/\S/.test(text) || rules.length === 0) return null;
  const hay = filterHaystack(text);
  const lower = text.toLowerCase();
  for (const rule of rules) {
    const p = rule.pattern;
    const hit =
      p === ''
        ? lower.includes(rule.term)
        : rule.match === 'anywhere'
          ? hay.includes(p)
          : rule.match === 'prefix'
            ? hay.includes(` ${p}`)
            : hay.includes(` ${p} `) || hay.includes(` ${p}s `) || hay.includes(` ${p}es `);
    if (hit) return rule.term;
  }
  return null;
}

const DISGUISED_DOT = /\s*(\[\.\]|\(\.\)|\[dot\]|\(dot\)|\{dot\})\s*/g;
const HOST = /((?:[a-z0-9-]+\.)+[a-z]{2,63})/g;
const NUMERIC_HOST = /:\/\/([0-9]{1,3}(?:\.[0-9]{1,3}){3})/g;

/** Every site a text names, as the server finds them (`private.filter_hosts`); at most 20. */
export function extractHosts(text: string): string[] {
  const t = foldText(text).replace(DISGUISED_DOT, '.').replace(/\s+dot\s+/g, '.');
  const hosts = new Set<string>();
  for (const m of t.matchAll(HOST)) {
    const host = m[1].replace(/^www\./, '');
    if (host !== '') hosts.add(host);
  }
  for (const m of t.matchAll(NUMERIC_HOST)) hosts.add(m[1]);
  return [...hosts].sort().slice(0, 20);
}

/** A term to show without spelling it out: first letter of each word, then stars ("f***"). */
export function maskTerm(term: string): string {
  return term
    .split(' ')
    .map((word) => {
      const chars = [...word];
      return chars.length <= 1 ? '*' : chars[0] + '*'.repeat(chars.length - 1);
    })
    .join(' ');
}
