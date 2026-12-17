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

type GroupPostData = { kind: 'group-post'; groupId: string; postId: string; tab: Tab };
/** Opens the group on its first tab (6.1ae: its picture was removed). Older apps read it too. */
type GroupData = { kind: 'group-post'; groupId: string };

export type PushContent = {
  title: string;
  body: string;
  data: GroupPostData | GroupData | { kind: 'report-decided' };
  channelId: string;
};

/**
 * 6.1ae: the Android channel for a moderator's decision about the person's own post or group
 * ("Moderator notices"). Always sent, with no switch in the app (the human's answer, 2026-12-17);
 * people can still silence the channel in the phone's settings. An app that hasn't created the
 * channel (builds before 6.1ae) doesn't show it on Android.
 */
export const MODERATOR_NOTICES_CHANNEL = 'moderator-notices';

/** A group post's push: its data always says which group and tab. */
export type GroupPushContent = PushContent & { data: GroupPostData };

/**
 * 6.1ab: a moderator decided on reports the person made. It says nothing about what was reported
 * or what was decided (a lock screen is not private); tapping it opens Profile → Your reports.
 */
export const REPORT_DECIDED_PUSH: PushContent = {
  title: 'A moderator reviewed your report',
  body: 'Tap to see what was decided.',
  data: { kind: 'report-decided' },
  channelId: 'report-updates',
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
}): GroupPushContent {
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

/**
 * 6.1ae: a moderator removed the person's post or reply after a report. Tapping it opens the group
 * on the thread's tab, where they see it greyed with the moderator's notice (6.1ab). Never who
 * reported it, the reason or the post's words.
 */
export function composeRemovedPostPush(post: {
  id: string;
  groupId: string;
  tab: Tab;
  isReply: boolean;
}): PushContent {
  return {
    title: post.isReply ? 'A moderator removed your reply' : 'A moderator removed your post',
    body: 'It broke the community guidelines. Tap to see it.',
    data: { kind: 'group-post', groupId: post.groupId, postId: post.id, tab: post.tab },
    channelId: MODERATOR_NOTICES_CHANNEL,
  };
}

/** 6.1ae: a moderator removed a reported group's picture; to its owner and admins. */
export function composeRemovedPicturePush(group: {
  groupId: string;
  groupName: string;
}): PushContent {
  const name = group.groupName.trim();
  return {
    title: 'A moderator removed your group’s picture',
    body: name
      ? `The picture of ${snippet(name, 60)} broke the community guidelines. Tap to open the group.`
      : 'It broke the community guidelines. Tap to open the group.',
    data: { kind: 'group-post', groupId: group.groupId },
    channelId: MODERATOR_NOTICES_CHANNEL,
  };
}
