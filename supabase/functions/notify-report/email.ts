// The email a moderator gets about a new report (R6, task 4.4). It says what kind of thing was
// reported and when, and where to look; it never includes the reported words, names, the reason
// or anyone's address, so nothing sensitive sits in mailboxes or the email provider's logs.

export type ReportKind = 'post' | 'user' | 'group';

export type ReportEmail = { subject: string; text: string; html: string };

const KIND_WORDS: Record<ReportKind, string> = {
  post: 'a post',
  user: 'a person',
  group: 'a group',
};

/** "30 Nov 2026, 09:41 UTC". */
export function formatReportTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'just now';
  const day = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(date);
  return `${day}, ${time} UTC`;
}

export function composeReportEmail(kind: ReportKind, createdAt: string): ReportEmail {
  const what = KIND_WORDS[kind];
  const when = formatReportTime(createdAt);
  const subject = `Grow365: ${what} was reported`;
  const lines = [
    `Someone reported ${what} in Grow365 (${when}).`,
    '',
    'Please review it within 24 hours: open the Grow365 app, then Profile, then Moderation.',
    'What was reported and why is shown there, not in this email.',
    '',
    'You get this email because your Grow365 account is a moderator.',
  ];
  const html = [
    `<p>Someone reported ${what} in Grow365 (${when}).</p>`,
    '<p>Please review it within 24 hours: open the Grow365 app, then <b>Profile</b>, then <b>Moderation</b>. What was reported and why is shown there, not in this email.</p>',
    '<p style="color:#555">You get this email because your Grow365 account is a moderator.</p>',
  ].join('\n');
  return { subject, text: lines.join('\n'), html };
}
