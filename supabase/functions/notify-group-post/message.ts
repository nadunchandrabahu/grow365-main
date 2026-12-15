// What a group push says (SPEC R9; open question 5 answered 2026-12-01: show the text). Title: the
// group's name. Body: "{author name}: {first 80 characters}". Tapping it opens the group on the
// post's tab (the app reads data.kind, data.groupId and data.tab: the kind of the thread, so a reply
// opens its parent's tab). Android puts it on the channel for its kind, so people can silence
// messages, questions or prayer requests in the phone's settings too.

import type { PostKind, Tab } from './recipients.ts';

export const BODY_CHARACTERS = 80;
export const CHANNELS: Record<PostKind, string> = {
  message: 'group-messages',
  question: 'group-questions',
  prayer: 'group-prayer',
  // 6.1f "I did it": its own channel, so people can silence it in the phone's settings too.
  practice: 'group-practice',
};

export type PushContent = {
  title: string;
  body: string;
  data: { kind: 'group-post'; groupId: string; postId: string; tab: Tab };
  channelId: string;
};

/** Runs of whitespace become one space; cut at 80 characters (not UTF-16 units) with "…". */
export function snippet(text: string, limit = BODY_CHARACTERS): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const characters = [...flat];
  if (characters.length <= limit) return flat;
  return `${characters.slice(0, limit).join('').trimEnd()}…`;
}

export function composePush(post: {
  id: string;
  groupId: string;
  groupName: string;
  authorName: string;
  kind: PostKind;
  /** The kind of the thread (the parent's, for a reply): the tab the tap opens. */
  tab: Tab;
  body: string;
}): PushContent {
  const author = post.authorName.trim() || 'Someone';
  // An "I did it" (6.1f) says so: "Amy did it: I called my sister…".
  const lead = post.kind === 'practice' ? `${author} did it` : author;
  return {
    title: post.groupName.trim() || 'Grow365',
    // The note on a share is optional (2026-12-15): with no words it's just "Amy did it".
    body: post.body.trim() ? `${lead}: ${snippet(post.body)}` : lead,
    data: { kind: 'group-post', groupId: post.groupId, postId: post.id, tab: post.tab },
    channelId: CHANNELS[post.kind],
  };
}
