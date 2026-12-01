// The Expo Push API (https://docs.expo.dev/push-notifications/sending-notifications/): send in
// batches of 100, then read each ticket; receipts later in batches of 1,000. `fetch` is injected
// so the Deno tests need no network. Never log tokens or message text.

import type { PushContent } from './message.ts';

export const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send';
export const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
export const SEND_BATCH = 100;
export const RECEIPT_BATCH = 1000;

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

export type Ticket = { status: 'ok'; id: string } | { status: 'error'; error: string };

/** What happened to each token: a ticket to check later, or an error now. */
export type SendResult = { token: string; ticket: Ticket }[];

function headers(accessToken: string | null): HeadersInit {
  return {
    accept: 'application/json',
    'content-type': 'application/json',
    ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
  };
}

export function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function toTicket(raw: unknown): Ticket {
  if (typeof raw === 'object' && raw !== null) {
    const r = raw as Record<string, unknown>;
    if (r.status === 'ok' && typeof r.id === 'string') return { status: 'ok', id: r.id };
    if (r.status === 'error') {
      const details = r.details as Record<string, unknown> | undefined;
      const error = typeof details?.error === 'string' ? details.error : 'Unknown';
      return { status: 'error', error };
    }
  }
  return { status: 'error', error: 'BadResponse' };
}

/**
 * Sends the same content to every token, 100 per request. A request that fails as a whole marks
 * its tokens `RequestFailed` (they're kept; only DeviceNotRegistered removes a token).
 */
export async function sendPushes(
  fetchFn: Fetch,
  tokens: string[],
  content: PushContent,
  accessToken: string | null,
): Promise<SendResult> {
  const results: SendResult = [];
  for (const batch of chunks(tokens, SEND_BATCH)) {
    const messages = batch.map((to) => ({
      to,
      title: content.title,
      body: content.body,
      data: content.data,
      channelId: content.channelId,
      sound: 'default',
      priority: 'high',
    }));
    let tickets: unknown[] = [];
    try {
      const response = await fetchFn(EXPO_SEND_URL, {
        method: 'POST',
        headers: headers(accessToken),
        body: JSON.stringify(messages),
      });
      const json = (await response.json()) as { data?: unknown };
      if (response.ok && Array.isArray(json.data)) tickets = json.data;
    } catch {
      tickets = [];
    }
    batch.forEach((token, i) => {
      results.push({
        token,
        ticket:
          i < tickets.length ? toTicket(tickets[i]) : { status: 'error', error: 'RequestFailed' },
      });
    });
  }
  return results;
}

/** Receipt errors by ticket id (only the ones Expo has an answer for yet). */
export async function readReceipts(
  fetchFn: Fetch,
  ticketIds: string[],
  accessToken: string | null,
): Promise<Map<string, { status: 'ok' } | { status: 'error'; error: string }>> {
  const out = new Map<string, { status: 'ok' } | { status: 'error'; error: string }>();
  for (const batch of chunks(ticketIds, RECEIPT_BATCH)) {
    try {
      const response = await fetchFn(EXPO_RECEIPTS_URL, {
        method: 'POST',
        headers: headers(accessToken),
        body: JSON.stringify({ ids: batch }),
      });
      if (!response.ok) continue;
      const json = (await response.json()) as { data?: Record<string, unknown> };
      for (const [id, raw] of Object.entries(json.data ?? {})) {
        const r = raw as Record<string, unknown>;
        if (r?.status === 'ok') out.set(id, { status: 'ok' });
        else if (r?.status === 'error') {
          const details = r.details as Record<string, unknown> | undefined;
          out.set(id, {
            status: 'error',
            error: typeof details?.error === 'string' ? details.error : 'Unknown',
          });
        }
      }
    } catch {
      // Try these again next time.
    }
  }
  return out;
}
