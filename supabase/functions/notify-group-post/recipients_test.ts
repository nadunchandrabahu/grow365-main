import { assertEquals } from 'jsr:@std/assert@1.0.13';

import {
  asPostKind,
  recipientTokens,
  recipientUserIds,
  type RecipientInput,
} from './recipients.ts';

// R9 recipient rules (task 5.4): author excluded, muted groups, the toggle for the post's kind
// (missing settings = on), and people who blocked the author (R6).

const base: RecipientInput = {
  authorId: 'author',
  kind: 'message',
  members: [
    { userId: 'author', muted: false },
    { userId: 'amy', muted: false },
    { userId: 'ben', muted: false },
  ],
  prefs: [],
  blockedAuthor: [],
  tokens: [
    { userId: 'author', token: 'T-author' },
    { userId: 'amy', token: 'T-amy-phone' },
    { userId: 'amy', token: 'T-amy-tablet' },
    { userId: 'ben', token: 'T-ben' },
  ],
};

Deno.test('every other member is told, on each of their phones; never the author', () => {
  assertEquals(recipientUserIds(base).sort(), ['amy', 'ben']);
  assertEquals(recipientTokens(base).sort(), ['T-amy-phone', 'T-amy-tablet', 'T-ben']);
});

Deno.test('a member who muted the group is skipped', () => {
  const input = {
    ...base,
    members: base.members.map((m) => (m.userId === 'ben' ? { ...m, muted: true } : m)),
  };
  assertEquals(recipientUserIds(input), ['amy']);
});

Deno.test('messages follow the New messages toggle, questions the New questions toggle', () => {
  const prefs = [
    { userId: 'amy', groupMessages: false, groupQuestions: true, groupPrayer: true },
    { userId: 'ben', groupMessages: true, groupQuestions: false, groupPrayer: true },
  ];
  assertEquals(recipientUserIds({ ...base, prefs, kind: 'message' }), ['ben']);
  assertEquals(recipientUserIds({ ...base, prefs, kind: 'question' }), ['amy']);
});

Deno.test('prayer requests follow the Prayer requests toggle only', () => {
  const prefs = [
    { userId: 'amy', groupMessages: false, groupQuestions: false, groupPrayer: true },
    { userId: 'ben', groupMessages: true, groupQuestions: true, groupPrayer: false },
  ];
  assertEquals(recipientUserIds({ ...base, prefs, kind: 'prayer' }), ['amy']);
  assertEquals(recipientUserIds({ ...base, kind: 'prayer' }).sort(), ['amy', 'ben']);
});

Deno.test("a kind the database might send that we don't know is treated as a message", () => {
  assertEquals(asPostKind('prayer'), 'prayer');
  assertEquals(asPostKind('question'), 'question');
  assertEquals(asPostKind('poll'), 'message');
  assertEquals(asPostKind(null), 'message');
});

Deno.test('no saved settings means both toggles are on (R9 defaults)', () => {
  assertEquals(recipientUserIds({ ...base, kind: 'question' }).sort(), ['amy', 'ben']);
});

Deno.test('someone who blocked the author hears nothing from them (R6)', () => {
  assertEquals(recipientUserIds({ ...base, blockedAuthor: ['amy'] }), ['ben']);
  assertEquals(recipientTokens({ ...base, blockedAuthor: ['amy'] }), ['T-ben']);
});

Deno.test('tokens of people outside the group, or repeated, are not used twice', () => {
  const input = {
    ...base,
    tokens: [
      ...base.tokens,
      { userId: 'stranger', token: 'T-stranger' },
      { userId: 'ben', token: 'T-ben' },
    ],
  };
  assertEquals(recipientTokens(input).sort(), ['T-amy-phone', 'T-amy-tablet', 'T-ben']);
});

Deno.test('a group of one (only the author) tells nobody', () => {
  assertEquals(recipientTokens({ ...base, members: [{ userId: 'author', muted: false }] }), []);
});
