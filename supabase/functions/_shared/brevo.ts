// Sends one email through Brevo's transactional API (the provider already sending the dev
// project's auth emails; decided with the human 2026-11-30, D16). Used by notify-report and,
// since 6.1aa, by delete-account and purge-closed-accounts. The API key comes only from the
// function secrets (BREVO_API_KEY). Never log the key, the address or the response body.
/** One email: a subject, a plain-text body and the same as simple HTML. */
export type Email = { subject: string; text: string; html: string };

export const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

export type Sender = { name: string; email: string };
export type SendResult = { ok: boolean; status: number };
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export async function sendWithBrevo(opts: {
  apiKey: string;
  sender: Sender;
  to: string;
  email: Email;
  fetchFn?: FetchLike;
}): Promise<SendResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  try {
    const response = await fetchFn(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': opts.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: opts.sender,
        to: [{ email: opts.to }],
        subject: opts.email.subject,
        textContent: opts.email.text,
        htmlContent: opts.email.html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    await response.body?.cancel();
    return { ok: response.ok, status: response.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

/** "Grow365 <noreply@grow365.net>" or a bare address → a Brevo sender; null if malformed. */
export function parseSender(value: string | undefined): Sender | null {
  if (!value) return null;
  const named = /^\s*(.+?)\s*<([^<>\s@]+@[^<>\s@]+\.[^<>\s@]+)>\s*$/.exec(value);
  if (named) return { name: named[1], email: named[2] };
  const bare = /^\s*([^<>\s@]+@[^<>\s@]+\.[^<>\s@]+)\s*$/.exec(value);
  return bare ? { name: 'Grow365', email: bare[1] } : null;
}
