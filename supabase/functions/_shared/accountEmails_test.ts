import { assertEquals, assertMatch, assertNotMatch, assertThrows } from 'jsr:@std/assert@1.0.13';

import { closedEmail, deletedEmail, deletionDate, reminderEmail } from './accountEmails.ts';

// 6.1aa: the account emails say the date and what to do, nothing else.

Deno.test('the deletion date is written in the person’s time zone', () => {
  // 11:30 UTC on 14 January is already 15 January in Kiritimati (UTC+14), still 14th in Honolulu.
  assertEquals(deletionDate('2027-01-14T11:30:00Z', 'Pacific/Kiritimati'), '15 January 2027');
  assertEquals(deletionDate('2027-01-14T11:30:00Z', 'Pacific/Honolulu'), '14 January 2027');
  assertEquals(deletionDate('2027-01-14T11:30:00Z', 'UTC'), '14 January 2027');
});

Deno.test('an unknown time zone falls back to UTC; a bad time is refused', () => {
  assertEquals(deletionDate('2027-01-14T11:30:00Z', 'Not/AZone'), '14 January 2027');
  assertThrows(() => deletionDate('not a date', 'UTC'), RangeError);
});

Deno.test('closing: the date and how to restore', () => {
  const mail = closedEmail('15 January 2027');
  assertEquals(mail.subject, 'Your Grow365 account is closed');
  assertMatch(mail.text, /deleted, with everything in it, on 15 January 2027\./);
  assertMatch(mail.text, /tap Restore my account/);
  assertMatch(mail.text, /If you didn’t close your account/);
  assertMatch(mail.html, /^<p>Your Grow365 account is closed\./);
});

Deno.test('the reminder names the date in its subject', () => {
  const mail = reminderEmail('15 January 2027');
  assertEquals(mail.subject, 'Your Grow365 account will be deleted on 15 January 2027');
  assertMatch(mail.text, /sign in to Grow365 before then and tap Restore my account/);
});

Deno.test('the confirmation says it is done', () => {
  const mail = deletedEmail();
  assertEquals(mail.subject, 'Your Grow365 account has been deleted');
  assertMatch(mail.text, /has been deleted, with everything in it, as you asked\./);
});

Deno.test('HTML is escaped', () => {
  const mail = closedEmail('<b>&"');
  assertMatch(mail.html, /&lt;b&gt;&amp;&quot;/);
  assertNotMatch(mail.html, /<b>/);
});
