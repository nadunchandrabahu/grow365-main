// The summary a moderator gets about open reports (R6; task 4.4, a summary twice a day since
// 6.1ad on 2026-12-17). It says how many reported things are waiting, how many are new since the
// last summary, when the oldest was reported (in the moderator's own timezone) and where to look.
// It never includes the reported words, names, reasons or anyone's address, so nothing sensitive
// sits in mailboxes or the email provider's logs.

export type ReportEmail = { subject: string; text: string; html: string };

export type DigestCounts = {
  /** The moderator's timezone (profiles.timezone, IANA). */
  timezone: string;
  /** Reported things still open, counted as the Moderation queue shows them (one per thing). */
  openThings: number;
  /** Of those, the ones reported since this moderator's last summary. */
  newThings: number;
  /** When the oldest open thing was first reported (ISO). */
  oldestOpenAt: string;
};

function validZone(timezone: string): string {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: timezone });
    return timezone;
  } catch {
    return 'UTC';
  }
}

/** "16 Dec 2026, 09:41 GMT+14", in the given timezone (UTC when it isn't a known one). */
export function formatReportTime(iso: string, timezone = 'UTC'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'recently';
  const timeZone = validZone(timezone);
  const day = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(date);
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
    timeZoneName: 'short',
  }).format(date);
  return `${day}, ${time}`;
}

function things(n: number): string {
  return n === 1 ? '1 reported thing is' : `${n} reported things are`;
}

export function composeDigestEmail(counts: DigestCounts): ReportEmail {
  const { openThings, newThings } = counts;
  const subject = `Grow365: ${openThings} ${openThings === 1 ? 'report' : 'reports'} to review`;
  const newPart =
    newThings === 0
      ? ' None are new since your last summary.'
      : newThings === openThings
        ? openThings === 1
          ? ' It is new since your last summary.'
          : ' All are new since your last summary.'
        : ` ${newThings} ${newThings === 1 ? 'is' : 'are'} new since your last summary.`;
  const first = `${things(openThings)} waiting for review in Grow365.${newPart}`;
  const oldest = `The oldest was reported on ${formatReportTime(counts.oldestOpenAt, counts.timezone)}.`;
  const review =
    'Please review within 24 hours: open the Grow365 app, then Profile, Safety, Moderation. What was reported and why is shown there, not in this email.';
  const why =
    'You get this summary at 8:00 and 18:00 in your Grow365 timezone when reports are waiting, because your Grow365 account is a moderator.';
  const text = [first, oldest, '', review, '', why].join('\n');
  const html = [
    `<p>${first}<br>${oldest}</p>`,
    '<p>Please review within 24 hours: open the Grow365 app, then <b>Profile</b>, <b>Safety</b>, <b>Moderation</b>. What was reported and why is shown there, not in this email.</p>',
    `<p style="color:#555">${why}</p>`,
  ].join('\n');
  return { subject, text, html };
}
