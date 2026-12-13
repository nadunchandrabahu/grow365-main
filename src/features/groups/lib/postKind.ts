/**
 * The kinds of top-level group post, one tab each on the group screen (2026-12-02): messages
 * (Discussion), questions and prayer requests. Replies are always messages.
 */
export const POST_KINDS = ['message', 'question', 'prayer'] as const;
export type PostKind = (typeof POST_KINDS)[number];

/** A route or push value as a post kind (the tab to open), or null when it isn't one. */
export function postKindParam(value: unknown): PostKind | null {
  return POST_KINDS.find((kind) => kind === value) ?? null;
}

/**
 * Every kind a top-level post can be: the tabs' kinds, plus "I did it" shares (6.1f, R13), which
 * only record_practice writes and which Discussion (the 'message' tab) shows.
 */
export type AnyPostKind = PostKind | 'practice';

/** The kinds of top-level post a tab shows: Discussion carries "I did it" shares too. */
export function kindsInTab(tab: PostKind): AnyPostKind[] {
  return tab === 'message' ? ['message', 'practice'] : [tab];
}
