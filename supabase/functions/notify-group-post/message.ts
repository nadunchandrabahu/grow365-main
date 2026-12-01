// What a group push says (SPEC R9; open question 5 answered 2026-12-01: show the text). Title: the
// group's name. Body: "{author name}: {first 80 characters}". Tapping it opens the group (the app
// reads data.kind and data.groupId). Android puts it on the channel for its kind, so people can
// silence messages or questions in the phone's settings too.

import type { PostKind } from './recipients.ts';

export const BODY_CHARACTERS = 80;
export const CHANNELS: Record<PostKind, string> = {
  message: 'group-messages',
  question: 'group-questions',
};

export type PushContent = {
  title: string;
  body: string;
  data: { kind: 'group-post'; groupId: string; postId: string };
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
  body: string;
}): PushContent {
  const author = post.authorName.trim() || 'Someone';
  return {
    title: post.groupName.trim() || 'Grow365',
    body: `${author}: ${snippet(post.body)}`,
    data: { kind: 'group-post', groupId: post.groupId, postId: post.id },
    channelId: CHANNELS[post.kind],
  };
}
