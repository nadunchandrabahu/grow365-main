// Who is told about a new group post (SPEC R9; task 5.4). Pure: notify-group-post reads the rows
// with the service role and passes them in; Deno tests cover every rule.
//
// A member gets the push when all of these hold:
//   - they aren't the author;
//   - they haven't muted the group (group_members.muted);
//   - their toggle for this kind of post is on (notification_prefs; no row = the R9 defaults, on);
//   - they haven't blocked the author (R6: blocking stops notifications from that person).
// Each of their phones (push_tokens) gets one copy.

export type PostKind = 'message' | 'question' | 'prayer';

/** Anything else from the database is treated as a message (the safest default switch). */
export function asPostKind(value: unknown): PostKind {
  return value === 'question' || value === 'prayer' ? value : 'message';
}

export type GroupPrefs = {
  userId: string;
  groupMessages: boolean;
  groupQuestions: boolean;
  groupPrayer: boolean;
};

export type RecipientInput = {
  authorId: string;
  kind: PostKind;
  members: { userId: string; muted: boolean }[];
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
