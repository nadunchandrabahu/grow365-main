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
