import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import {
  compileRules,
  extractHosts,
  findBlockedTerm,
  maskTerm,
  type ContentRule,
} from '@/lib/contentFilter';
import { isOfflineError } from '@/lib/errors';

// 6.1ac: warn while people type, before Post (SPEC R6). The server checks again on save, so if the
// lists can't load (offline) nothing is shown here and the server's answer is the warning.

/** Query keys for the filter: kept apart from `safetyKeys` so reporting doesn't reload them. */
export const contentKeys = {
  all: ['content-filter'] as const,
  rules: () => [...contentKeys.all, 'rules'] as const,
  links: (hosts: string) => [...contentKeys.all, 'links', hosts] as const,
};

/** Why a link is refused (blocked_domains.reason, or `ip` for a numeric address). */
export type LinkReason = 'adult' | 'gambling' | 'scam' | 'malware' | 'shortener' | 'other' | 'ip';

export type ContentProblem =
  | { kind: 'word'; masked: string }
  | { kind: 'link'; host: string; reason: LinkReason };

const ruleRow = z.object({ term: z.string(), match: z.enum(['word', 'prefix', 'anywhere']) });
const linkRow = z.object({
  host: z.string(),
  reason: z.enum(['adult', 'gambling', 'scam', 'malware', 'shortener', 'other', 'ip']),
});

export function toContentRules(data: unknown): ContentRule[] {
  return compileRules(z.array(ruleRow).parse(data ?? []));
}

export function toBlockedLinks(data: unknown): { host: string; reason: LinkReason }[] {
  return z.array(linkRow).parse(data ?? []);
}

function shouldRetry(failures: number, error: unknown): boolean {
  return !isOfflineError(error) && failures < 1;
}

// The lists change rarely (moderators, in the dashboard): read once a day, kept for the session.
const RULES_STALE_MS = 24 * 60 * 60 * 1000;
const LINKS_STALE_MS = 60 * 60 * 1000;
/** How long typing must pause before a new link is asked about. */
export const LINK_CHECK_DELAY_MS = 400;

/** The blocked terms, compiled once. */
export function useContentRules(enabled = true) {
  const { client, session } = useAuth();
  return useQuery({
    queryKey: contentKeys.rules(),
    queryFn: async () => {
      const { data, error } = await client.rpc('content_rules');
      if (error) throw error;
      return toContentRules(data);
    },
    enabled: enabled && session !== null,
    staleTime: RULES_STALE_MS,
    gcTime: Infinity,
    retry: shouldRetry,
  });
}

/** `value`, once it has stopped changing for `delayMs`. */
function useSettled<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

/**
 * What's wrong with a draft, if anything: a blocked word (shown masked) or a link to a blocked
 * site. Words are checked on the phone; the sites a draft names are asked about once typing
 * pauses, and each set of names only once an hour.
 */
export function useContentCheck(text: string, enabled = true): ContentProblem | null {
  const { client, session } = useAuth();
  const rules = useContentRules(enabled);
  const deferred = useDeferredValue(text);

  const term = useMemo(
    () => (rules.data ? findBlockedTerm(deferred, rules.data) : null),
    [deferred, rules.data],
  );
  const hostsKey = useMemo(() => extractHosts(deferred).join(' '), [deferred]);
  const settledHosts = useSettled(hostsKey, LINK_CHECK_DELAY_MS);
  // Only hosts still in the draft count, so deleting a link clears its warning at once.
  const current = new Set(hostsKey === '' ? [] : hostsKey.split(' '));

  const links = useQuery({
    queryKey: contentKeys.links(settledHosts),
    queryFn: async () => {
      const { data, error } = await client.rpc('check_links', {
        p_hosts: settledHosts.split(' '),
      });
      if (error) throw error;
      return toBlockedLinks(data);
    },
    enabled: enabled && session !== null && settledHosts !== '',
    staleTime: LINKS_STALE_MS,
    retry: shouldRetry,
  });

  if (!enabled) return null;
  const link = links.data?.find((l) => current.has(l.host));
  if (link) return { kind: 'link', host: link.host, reason: link.reason };
  if (term) return { kind: 'word', masked: maskTerm(term) };
  return null;
}

/** The sentence under the box. */
export function contentProblemMessage(problem: ContentProblem): string {
  if (problem.kind === 'word') {
    return `Please change “${problem.masked}”. Words like this aren’t allowed in Grow365.`;
  }
  switch (problem.reason) {
    case 'shortener':
      return `Shortened links like ${problem.host} hide where they go. Paste the full link instead.`;
    case 'ip':
      return 'Links to a number address aren’t allowed. Use the site’s name instead.';
    default:
      return `Links to ${problem.host} aren’t allowed in Grow365. Please remove it.`;
  }
}
