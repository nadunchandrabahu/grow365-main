// The account emails (6.1aa, R10), sent through Brevo: when an account is closed, 7 days before a
// closed account is deleted, and once it has been deleted (Apple asks for a confirmation when
// deletion is complete). They carry the date and what to do, nothing else: no name, no content.

import type { Email } from './brevo.ts';

/** "15 January 2027" in the person's time zone (UTC if theirs isn't known). */
export function deletionDate(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new RangeError('deletionDate needs an ISO time');
  const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };
  try {
    return new Intl.DateTimeFormat('en-GB', { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(date);
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function email(subject: string, paragraphs: string[]): Email {
  return {
    subject,
    text: paragraphs.join('\n\n'),
    html: paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n'),
  };
}

export function closedEmail(date: string): Email {
  return email('Your Grow365 account is closed', [
    `Your Grow365 account is closed. It will be deleted, with everything in it, on ${date}.`,
    'Changed your mind? Sign in to Grow365 before then and tap Restore my account. Your journal, groups and posts will be as you left them.',
    'If you didn’t close your account, sign in and restore it, then change your password.',
  ]);
}

export function reminderEmail(date: string): Email {
  return email(`Your Grow365 account will be deleted on ${date}`, [
    `Your closed Grow365 account will be deleted, with everything in it, on ${date}.`,
    'To keep it, sign in to Grow365 before then and tap Restore my account. Otherwise there’s nothing you need to do.',
  ]);
}

export function deletedEmail(): Email {
  return email('Your Grow365 account has been deleted', [
    'Your Grow365 account has been deleted, with everything in it, as you asked.',
    'Thank you for reading with us.',
  ]);
}
