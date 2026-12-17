import { assertEquals } from 'jsr:@std/assert@1.0.13';

import {
  composePush,
  composeRemovedPicturePush,
  composeRemovedPostPush,
  MODERATOR_NOTICES_CHANNEL,
  snippet,
} from './message.ts';

// R9 text (task 5.4): the group's name as the title, "{author}: {first 80 characters}" as the body.

const POST = {
  id: '00000000-0000-4000-8000-0000000000b1',
  groupId: '00000000-0000-4000-8000-0000000000c1',
  groupName: 'Morning Psalms',
  authorName: 'Bob',
  kind: 'message' as const,
  tab: 'message' as const,
  body: 'Verse 4 stayed with me all morning.',
};

Deno.test('title is the group, body is the author and the text, tap opens the group', () => {
  assertEquals(composePush(POST), {
    title: 'Morning Psalms',
    body: 'Bob: Verse 4 stayed with me all morning.',
    data: { kind: 'group-post', groupId: POST.groupId, postId: POST.id, tab: 'message' },
    channelId: 'group-messages',
  });
});

Deno.test('questions go to the questions channel', () => {
  assertEquals(composePush({ ...POST, kind: 'question' }).channelId, 'group-questions');
});

Deno.test('prayer requests go to the prayer channel and open the Prayer tab', () => {
  const push = composePush({ ...POST, kind: 'prayer', tab: 'prayer' });
  assertEquals(push.channelId, 'group-prayer');
  assertEquals(push.data.tab, 'prayer');
});

Deno.test("a reply goes to the messages channel but opens its thread's tab", () => {
  const push = composePush({ ...POST, kind: 'message', tab: 'prayer' });
  assertEquals(push.channelId, 'group-messages');
  assertEquals(push.data.tab, 'prayer');
});

Deno.test('long text is cut at 80 characters with an ellipsis; short text is left alone', () => {
  const long = 'a'.repeat(79) + ' bcdefgh';
  assertEquals(snippet(long), 'a'.repeat(79) + '…');
  assertEquals([...snippet('x'.repeat(200))].length, 81);
  assertEquals(snippet('x'.repeat(80)), 'x'.repeat(80));
});

Deno.test('line breaks and runs of spaces become single spaces', () => {
  assertEquals(snippet('  Line one\n\n  line   two  '), 'Line one line two');
});

Deno.test('counts characters, not UTF-16 units (emoji are one each)', () => {
  const text = '🙏'.repeat(85);
  assertEquals(snippet(text), '🙏'.repeat(80) + '…');
});

Deno.test('missing names still read sensibly', () => {
  const push = composePush({ ...POST, authorName: '  ', groupName: '' });
  assertEquals(push.title, 'Grow365');
  assertEquals(push.body, 'Someone: Verse 4 stayed with me all morning.');
});

Deno.test('an "I did it" says who did it, on its own channel, opening Discussion', () => {
  const push = composePush({
    ...POST,
    kind: 'practice',
    tab: 'message',
    body: 'I called my sister and said sorry.',
  });
  assertEquals(push.body, 'Bob did it: I called my sister and said sorry.');
  assertEquals(push.channelId, 'group-practice');
  assertEquals(push.data.tab, 'message');
});

Deno.test(
  'a "Did it" with no words says just who did it (the note is optional, 2026-12-15)',
  () => {
    const push = composePush({ ...POST, kind: 'practice', tab: 'message', body: '' });
    assertEquals(push.body, 'Bob did it');
    assertEquals(push.channelId, 'group-practice');
  },
);

// 6.1ae: a moderator took down the person's post, reply or group picture.
Deno.test('a removed post or reply: plain words, no text or names, opens the thread', () => {
  const post = composeRemovedPostPush({
    id: POST.id,
    groupId: POST.groupId,
    tab: 'prayer',
    isReply: false,
  });
  assertEquals(post, {
    title: 'A moderator removed your post',
    body: 'It broke the community guidelines. Tap to see it.',
    data: { kind: 'group-post', groupId: POST.groupId, postId: POST.id, tab: 'prayer' },
    channelId: 'moderator-notices',
  });
  const reply = composeRemovedPostPush({ ...POST, tab: 'message', isReply: true });
  assertEquals(reply.title, 'A moderator removed your reply');
  assertEquals(MODERATOR_NOTICES_CHANNEL, 'moderator-notices');
});

Deno.test('a removed group picture names the group, shortened, and opens it', () => {
  const picture = composeRemovedPicturePush({
    groupId: POST.groupId,
    groupName: ' Morning Psalms ',
  });
  assertEquals(
    picture.body,
    'The picture of Morning Psalms broke the community guidelines. Tap to open the group.',
  );
  assertEquals(picture.data, { kind: 'group-post', groupId: POST.groupId });
  const long = composeRemovedPicturePush({ groupId: POST.groupId, groupName: 'x'.repeat(100) });
  assertEquals(
    long.body,
    `The picture of ${'x'.repeat(60)}… broke the community guidelines. Tap to open the group.`,
  );
  const blank = composeRemovedPicturePush({ groupId: POST.groupId, groupName: '  ' });
  assertEquals(blank.body, 'It broke the community guidelines. Tap to open the group.');
});
