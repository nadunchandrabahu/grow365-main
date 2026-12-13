// Who is told about a new group post (SPEC R9; task 5.4). Pure: notify-group-post reads the rows
// with the service role and passes them in; Deno tests cover every rule.
//
// A member gets the push when all of these hold:
//   - they aren't the author;
//   - they haven't muted the group (group_members.muted);
//   - their toggle for this kind of post is on (notification_prefs; no row = the R9 defaults, on);
//   - for an "I did it" (6.1f, R13), also the group's own switch (group_members.notify_practice);
//   - they haven't blocked the author (R6: blocking stops notifications from that person).
// Each of their phones (push_tokens) gets one copy.

export type PostKind = 'message' | 'question' | 'prayer' | 'practice';

/** The group screen's tabs, named by the kind they list: an "I did it" sits in Discussion. */
export type Tab = 'message' | 'question' | 'prayer';

/** Anything else from the database is treated as a message (the safest default switch). */
export function asPostKind(value: unknown): PostKind {
  return value === 'question' || value === 'prayer' || value === 'practice' ? value : 'message';
}

/** The tab a thread of this kind lives on. */
export function threadTab(kind: PostKind): Tab {
  return kind === 'practice' ? 'message' : kind;
}

export type GroupPrefs = {
  userId: string;
  groupMessages: boolean;
  groupQuestions: boolean;
  groupPrayer: boolean;
  /** 6.1f; missing means on, like a missing row. */
  groupPractice?: boolean;
};

export type RecipientInput = {
  authorId: string;
  kind: PostKind;
  /** notifyPractice: the member's switch for "I did it" in this group (missing means on). */
  members: { userId: string; muted: boolean; notifyPractice?: boolean }[];
  /** Only the members who have saved settings; anyone missing has the defaults (all on). */
  prefs: GroupPrefs[];
  /** Members who have blocked the author. */
  blockedAuthor: string[];
  tokens: { userId: string; token: string }[];
};

/** The members to notify, without duplicates. */
export function recipientUserIds(input: RecipientInput): string[] {
  const prefs = new Map(input.prefs.map((p) => [p.userId, p]));
  const blockers = new Set(input.blockedAuthor);
  const chosen = new Set<string>();
  for (const member of input.members) {
    if (member.userId === input.authorId || member.muted || blockers.has(member.userId)) continue;
    const saved = prefs.get(member.userId);
    const wanted =
      input.kind === 'question'
        ? (saved?.groupQuestions ?? true)
        : input.kind === 'prayer'
          ? (saved?.groupPrayer ?? true)
          : input.kind === 'practice'
            ? (saved?.groupPractice ?? true) && member.notifyPractice !== false
            : (saved?.groupMessages ?? true);
    if (wanted) chosen.add(member.userId);
  }
  return [...chosen];
}

/** The phones to send to: every token of every chosen member, each once. */
export function recipientTokens(input: RecipientInput): string[] {
  const people = new Set(recipientUserIds(input));
  const tokens = new Set<string>();
  for (const { userId, token } of input.tokens) {
    if (people.has(userId)) tokens.add(token);
  }
  return [...tokens];
}

/**
 * One "I did it" shared to several groups (6.1f): each person hears once, from the first of the
 * share's groups (in the order given) where they'd be told. The rest of their groups skip them.
 */
export function shareAudience(
  perPost: { postId: string; userIds: string[] }[],
): { postId: string; userIds: string[] }[] {
  const told = new Set<string>();
  return perPost.map(({ postId, userIds }) => {
    const fresh = userIds.filter((id) => !told.has(id));
    for (const id of fresh) told.add(id);
    return { postId, userIds: fresh };
  });
}
