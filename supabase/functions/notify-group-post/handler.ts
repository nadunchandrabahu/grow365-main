// notify-group-post (SPEC R9, §6; task 5.4). Called by the database through pg_net, never by users:
// verify_jwt = false, and the shared secret in x-grow365-webhook-secret is checked here (Vault
// notify_group_post_secret = function secret NOTIFY_GROUP_POST_SECRET).
//   - { post_id }: a new post. Reads it with the service role, picks the recipients
//     (recipients.ts), sends one push per phone through Expo (expo.ts), removes tokens Expo says
//     are dead (DeviceNotRegistered) and keeps the other tickets for the receipts check.
//   - { practice_id }: an "I did it" shared to one or more groups (6.1f, R13), announced once by
//     record_practice. Each group's post goes to its own members who want it, and each person
//     hears once, from the first of the share's groups (by id) where they would.
//   - { report_ids }: reports a moderator just decided (6.1ab; trigger reports_notify_reporters).
//     Each reporter hears once ("A moderator reviewed your report", nothing about what), except
//     the moderator who decided and anyone who turned report updates off. Since 6.1ae the author
//     of a post or reply the moderator removed hears "A moderator removed your post", and a
//     group's owner and admins hear when its picture was removed: always (no switch), never the
//     deciding moderator.
//   - { check_receipts: true }: from pg_cron every 30 minutes. Reads the receipts of tickets older
//     than 15 minutes, removes dead tokens and forgets the tickets.
//
// Pure module: the database and fetch are injected (index.ts wires the real ones), so the Deno
// tests need no network or keys. Log lines carry counts, codes and platforms only: never tokens,
// names or text. The one exception is Expo's own explanation of a push-key error (which app's key is
// missing or wrong), cleaned of tokens and account names (expo.ts credentialDetail).
import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { sameSecret } from '../_shared/secret.ts';
import { type PushError, readReceipts, type SendResult, sendPushes } from './expo.ts';
import {
  composePush,
  composeRemovedPicturePush,
  composeRemovedPostPush,
  type PushContent,
  REPORT_DECIDED_PUSH,
} from './message.ts';
import {
  type GroupPrefs,
  type PostKind,
  recipientTokens,
  recipientUserIds,
  shareAudience,
  type Tab,
} from './recipients.ts';

export const SECRET_HEADER = 'x-grow365-webhook-secret';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const RECEIPT_DELAY_MS = 15 * 60 * 1000;
export const TICKET_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type GroupPost = {
  id: string;
  groupId: string;
  authorId: string;
  kind: PostKind;
  /** The tab of the thread: its own kind's for a top-level post, the parent's for a reply. */
  tab: Tab;
  body: string;
  hidden: boolean;
  deleted: boolean;
  /** A reply (it has a parent): 6.1ae says "your reply". */
  isReply?: boolean;
};

export type PendingTicket = { ticketId: string; token: string };
/**
 * A report as notify-group-post needs it (6.1ab): who made it, whether and by whom it was decided;
 * since 6.1ae also what it was about and the outcome (reports.outcome).
 */
export type DecidedReport = {
  id: string;
  reporterId: string;
  open: boolean;
  decidedBy: string | null;
  targetType: 'post' | 'user' | 'group';
  targetId: string;
  outcome: string | null;
};
/** At most this many report ids in one call (a decision settles every report about one thing). */
export const REPORT_IDS_MAX = 500;
export type Platform = 'ios' | 'android';
export type PhoneToken = { userId: string; token: string; platform?: Platform };

/**
 * Failures grouped for the log: how many phones, on which platform, and Expo's explanation for a
 * push-key error (which app). Never the tokens themselves.
 */
export function groupFailures(
  failures: { error: PushError; platform?: Platform }[],
): Record<string, unknown>[] {
  const groups = new Map<string, Record<string, unknown> & { phones: number }>();
  for (const { error, platform } of failures) {
    const key = JSON.stringify([error.error, platform ?? null, error.detail ?? null]);
    const group = groups.get(key);
    if (group) group.phones += 1;
    else
      groups.set(key, {
        error: error.error,
        ...(platform ? { platform } : {}),
        phones: 1,
        ...(error.detail !== undefined ? { detail: error.detail } : {}),
      });
  }
  return [...groups.values()];
}

export type NotifyGroupPostDeps = {
  /** NOTIFY_GROUP_POST_SECRET. Empty means not configured: every call is refused. */
  secret: string;
  /** EXPO_ACCESS_TOKEN, only needed if the Expo account requires it. */
  accessToken: string | null;
  fetch: (input: string, init: RequestInit) => Promise<Response>;
  now: () => Date;
  getPost: (id: string) => Promise<GroupPost | null>;
  /** The posts of one "I did it" share, one per group (6.1f). */
  getPracticePosts: (practiceId: string) => Promise<GroupPost[]>;
  getGroupName: (groupId: string) => Promise<string>;
  getAuthorName: (userId: string) => Promise<string>;
  getMembers: (
    groupId: string,
  ) => Promise<{ userId: string; muted: boolean; notifyPractice?: boolean }[]>;
  getPrefs: (userIds: string[]) => Promise<GroupPrefs[]>;
  /** 6.1ab: these reports (missing ones are left out). */
  getReports: (ids: string[]) => Promise<DecidedReport[]>;
  /** 6.1ab: of these users, the ones who turned report updates off. */
  getReportUpdatesOff: (userIds: string[]) => Promise<string[]>;
  /** 6.1ae: the group's owner and admins. */
  getGroupManagers: (groupId: string) => Promise<string[]>;
  /** Of these users, the ones who have blocked the author. */
  getBlockersOf: (authorId: string, userIds: string[]) => Promise<string[]>;
  /** Each phone's token, and its platform so a failure can say which kind of phone it was. */
  getTokens: (userIds: string[]) => Promise<PhoneToken[]>;
  removeTokens: (tokens: string[]) => Promise<void>;
  savePending: (tickets: PendingTicket[]) => Promise<void>;
  /** Tickets created before this instant (oldest first, at most 1,000). */
  listPending: (before: Date) => Promise<PendingTicket[]>;
  deletePending: (ticketIds: string[]) => Promise<void>;
  deletePendingBefore: (before: Date) => Promise<void>;
  log?: (line: Record<string, unknown>) => void;
};

type Body =
  | { kind: 'post'; postId: string }
  | { kind: 'practice'; practiceId: string }
  | { kind: 'reports'; reportIds: string[] }
  | { kind: 'receipts' }
  | null;

async function readBody(request: Request): Promise<Body> {
  try {
    const body: unknown = await request.json();
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
    const b = body as Record<string, unknown>;
    if (b.check_receipts === true) return { kind: 'receipts' };
    if (typeof b.post_id === 'string' && UUID.test(b.post_id))
      return { kind: 'post', postId: b.post_id };
    if (typeof b.practice_id === 'string' && UUID.test(b.practice_id))
      return { kind: 'practice', practiceId: b.practice_id };
    if (
      Array.isArray(b.report_ids) &&
      b.report_ids.length > 0 &&
      b.report_ids.length <= REPORT_IDS_MAX &&
      b.report_ids.every((id) => typeof id === 'string' && UUID.test(id))
    )
      return { kind: 'reports', reportIds: [...new Set(b.report_ids as string[])] };
    return null;
  } catch {
    return null;
  }
}

export function createNotifyGroupPostHandler(deps: NotifyGroupPostDeps) {
  const log =
    deps.log ?? ((line) => console.log(JSON.stringify({ fn: 'notify-group-post', ...line })));

  async function notifyPost(postId: string): Promise<Response> {
    let post: GroupPost | null;
    try {
      post = await deps.getPost(postId);
    } catch {
      log({ event: 'lookup_failed', step: 'post' });
      return errorResponse(500, 'LOOKUP_FAILED', 'The post could not be read.');
    }
    if (post === null) return errorResponse(404, 'POST_NOT_FOUND', 'No such post.');
    // Deleted or hidden before the queue got to it (R9: never for hidden posts).
    if (post.hidden || post.deleted)
      return jsonResponse({ sent: 0, failed: 0, skipped: 'NOT_VISIBLE' });

    let tokens: string[];
    let groupName: string;
    let authorName: string;
    let platforms: Map<string, Platform | undefined>;
    try {
      const members = await deps.getMembers(post.groupId);
      const others = members.map((m) => m.userId).filter((id) => id !== post.authorId);
      if (others.length === 0)
        return jsonResponse({ sent: 0, failed: 0, skipped: 'NO_RECIPIENTS' });
      const [prefs, blockedAuthor, phoneTokens] = await Promise.all([
        deps.getPrefs(others),
        deps.getBlockersOf(post.authorId, others),
        deps.getTokens(others),
      ]);
      tokens = recipientTokens({
        authorId: post.authorId,
        kind: post.kind,
        members,
        prefs,
        blockedAuthor,
        tokens: phoneTokens,
      });
      if (tokens.length === 0)
        return jsonResponse({ sent: 0, failed: 0, skipped: 'NO_RECIPIENTS' });
      platforms = platformOf(phoneTokens);
      [groupName, authorName] = await Promise.all([
        deps.getGroupName(post.groupId),
        deps.getAuthorName(post.authorId),
      ]);
    } catch {
      log({ event: 'lookup_failed', step: 'recipients' });
      return errorResponse(500, 'LOOKUP_FAILED', 'The recipients could not be read.');
    }

    const content = composePush({
      id: post.id,
      groupId: post.groupId,
      groupName,
      authorName,
      kind: post.kind,
      tab: post.tab,
      body: post.body,
    });
    return deliver([{ tokens, content }], platforms);
  }

  function platformOf(phones: PhoneToken[]): Map<string, Platform | undefined> {
    return new Map(phones.map((p) => [p.token, p.platform]));
  }

  /** Sends each batch, forgets dead phones, keeps the tickets, and answers with the counts. */
  async function deliver(
    batches: { tokens: string[]; content: PushContent }[],
    platforms: Map<string, Platform | undefined>,
  ): Promise<Response> {
    const results: SendResult = (
      await Promise.all(
        batches.map((b) => sendPushes(deps.fetch, b.tokens, b.content, deps.accessToken)),
      )
    ).flat();
    const dead = results
      .filter((r) => r.ticket.status === 'error' && r.ticket.error === 'DeviceNotRegistered')
      .map((r) => r.token);
    const pending = results.flatMap((r) =>
      r.ticket.status === 'ok' ? [{ ticketId: r.ticket.id, token: r.token }] : [],
    );
    const sent = pending.length;
    const failed = results.length - sent;
    try {
      if (dead.length > 0) await deps.removeTokens(dead);
      if (pending.length > 0) await deps.savePending(pending);
    } catch {
      // The pushes went out; only the bookkeeping failed. The next receipts check catches up.
      log({ event: 'bookkeeping_failed' });
    }
    const failures = results.flatMap((r) =>
      r.ticket.status === 'error' ? [{ error: r.ticket, platform: platforms.get(r.token) }] : [],
    );
    // Which kinds of phone got theirs, so a failure on one platform stands out.
    const sentTo: Record<string, number> = {};
    for (const r of results) {
      const platform = platforms.get(r.token);
      if (r.ticket.status === 'ok' && platform) sentTo[platform] = (sentTo[platform] ?? 0) + 1;
    }
    log({
      event: 'sent',
      sent,
      failed,
      removed: dead.length,
      errors: [...new Set(failures.map((f) => f.error.error))],
      ...(failures.length > 0 ? { failures: groupFailures(failures) } : {}),
      ...(failures.length > 0 ? { sentTo } : {}),
    });
    if (sent === 0) return errorResponse(502, 'SEND_FAILED', 'No push could be sent.');
    return jsonResponse({ sent, failed, removed: dead.length });
  }

  async function notifyPractice(practiceId: string): Promise<Response> {
    let posts: GroupPost[];
    try {
      posts = await deps.getPracticePosts(practiceId);
    } catch {
      log({ event: 'lookup_failed', step: 'practice' });
      return errorResponse(500, 'LOOKUP_FAILED', 'The share could not be read.');
    }
    // Deleted or hidden before the queue got to it, or a share with no posts.
    const visible = posts
      .filter((p) => !p.hidden && !p.deleted)
      .sort((a, b) => (a.groupId < b.groupId ? -1 : a.groupId > b.groupId ? 1 : 0));
    if (visible.length === 0) return jsonResponse({ sent: 0, failed: 0, skipped: 'NOT_VISIBLE' });
    const authorId = visible[0].authorId;

    let batches: { tokens: string[]; content: PushContent }[];
    let platforms: Map<string, Platform | undefined>;
    try {
      const memberLists = await Promise.all(visible.map((p) => deps.getMembers(p.groupId)));
      const others = [
        ...new Set(
          memberLists
            .flat()
            .map((m) => m.userId)
            .filter((id) => id !== authorId),
        ),
      ];
      if (others.length === 0)
        return jsonResponse({ sent: 0, failed: 0, skipped: 'NO_RECIPIENTS' });
      const [prefs, blockedAuthor, phoneTokens] = await Promise.all([
        deps.getPrefs(others),
        deps.getBlockersOf(authorId, others),
        deps.getTokens(others),
      ]);
      const audience = shareAudience(
        visible.map((post, i) => ({
          postId: post.id,
          userIds: recipientUserIds({
            authorId,
            kind: 'practice',
            members: memberLists[i],
            prefs,
            blockedAuthor,
            tokens: phoneTokens,
          }),
        })),
      );
      platforms = platformOf(phoneTokens);
      const authorName = await deps.getAuthorName(authorId);
      batches = [];
      for (const [i, post] of visible.entries()) {
        const people = new Set(audience[i].userIds);
        const tokens = [
          ...new Set(phoneTokens.filter((t) => people.has(t.userId)).map((t) => t.token)),
        ];
        if (tokens.length === 0) continue;
        batches.push({
          tokens,
          content: composePush({
            id: post.id,
            groupId: post.groupId,
            groupName: await deps.getGroupName(post.groupId),
            authorName,
            kind: 'practice',
            tab: post.tab,
            body: post.body,
          }),
        });
      }
    } catch {
      log({ event: 'lookup_failed', step: 'recipients' });
      return errorResponse(500, 'LOOKUP_FAILED', 'The recipients could not be read.');
    }
    if (batches.length === 0) return jsonResponse({ sent: 0, failed: 0, skipped: 'NO_RECIPIENTS' });
    return deliver(batches, platforms);
  }

  async function notifyReports(reportIds: string[]): Promise<Response> {
    const batches: { tokens: string[]; content: PushContent }[] = [];
    let platforms: Map<string, Platform | undefined>;
    try {
      const reports = (await deps.getReports(reportIds)).filter((r) => !r.open);

      // Reporters: decided ones only, and never the moderator who decided (6.1ab).
      const reporters = [
        ...new Set(reports.filter((r) => r.reporterId !== r.decidedBy).map((r) => r.reporterId)),
      ];
      const off = reporters.length > 0 ? await deps.getReportUpdatesOff(reporters) : [];
      const wantUpdates = reporters.filter((id) => !off.includes(id));

      // 6.1ae: what was taken down, once per thing (a decision settles every report on it).
      const removed = new Map<string, DecidedReport>();
      for (const r of reports) {
        const takenDown =
          (r.outcome === 'removed' && r.targetType === 'post') ||
          (r.outcome === 'picture_removed' && r.targetType === 'group');
        if (takenDown && !removed.has(`${r.targetType}:${r.targetId}`))
          removed.set(`${r.targetType}:${r.targetId}`, r);
      }
      const notices: { userIds: string[]; content: PushContent }[] = [];
      for (const r of removed.values()) {
        if (r.targetType === 'post') {
          const post = await deps.getPost(r.targetId);
          // Deleted meanwhile, or the moderator removed their own post: nothing to say.
          if (post === null || post.deleted || post.authorId === r.decidedBy) continue;
          notices.push({
            userIds: [post.authorId],
            content: composeRemovedPostPush({
              id: post.id,
              groupId: post.groupId,
              tab: post.tab,
              isReply: post.isReply === true,
            }),
          });
        } else {
          const managers = (await deps.getGroupManagers(r.targetId)).filter(
            (id) => id !== r.decidedBy,
          );
          if (managers.length === 0) continue;
          const groupName = await deps.getGroupName(r.targetId);
          notices.push({
            userIds: [...new Set(managers)],
            content: composeRemovedPicturePush({ groupId: r.targetId, groupName }),
          });
        }
      }

      const everyone = [...new Set([...wantUpdates, ...notices.flatMap((n) => n.userIds)])];
      if (everyone.length === 0)
        return jsonResponse({ sent: 0, failed: 0, skipped: 'NO_RECIPIENTS' });
      const phoneTokens = await deps.getTokens(everyone);
      const tokensOf = (userIds: string[]) => {
        const wanted = new Set(userIds);
        return [...new Set(phoneTokens.filter((p) => wanted.has(p.userId)).map((p) => p.token))];
      };
      const updateTokens = tokensOf(wantUpdates);
      if (updateTokens.length > 0)
        batches.push({ tokens: updateTokens, content: REPORT_DECIDED_PUSH });
      for (const notice of notices) {
        const tokens = tokensOf(notice.userIds);
        if (tokens.length > 0) batches.push({ tokens, content: notice.content });
      }
      platforms = platformOf(phoneTokens);
    } catch {
      log({ event: 'lookup_failed', step: 'reports' });
      return errorResponse(500, 'LOOKUP_FAILED', 'The reports could not be read.');
    }
    if (batches.length === 0) return jsonResponse({ sent: 0, failed: 0, skipped: 'NO_RECIPIENTS' });
    return deliver(batches, platforms);
  }

  async function checkReceipts(): Promise<Response> {
    const now = deps.now().getTime();
    let pending: PendingTicket[];
    try {
      pending = await deps.listPending(new Date(now - RECEIPT_DELAY_MS));
    } catch {
      log({ event: 'lookup_failed', step: 'pending' });
      return errorResponse(500, 'LOOKUP_FAILED', 'The pending tickets could not be read.');
    }
    if (pending.length === 0) return jsonResponse({ checked: 0, removed: 0 });

    const receipts = await readReceipts(
      deps.fetch,
      pending.map((p) => p.ticketId),
      deps.accessToken,
    );
    const tokenOf = new Map(pending.map((p) => [p.ticketId, p.token]));
    const dead = new Set<string>();
    const failures: { error: PushError }[] = [];
    for (const [id, receipt] of receipts) {
      if (receipt.status !== 'error') continue;
      failures.push({ error: receipt });
      if (receipt.error === 'DeviceNotRegistered') {
        const token = tokenOf.get(id);
        if (token) dead.add(token);
      }
    }
    try {
      if (dead.size > 0) await deps.removeTokens([...dead]);
      if (receipts.size > 0) await deps.deletePending([...receipts.keys()]);
      // Tickets Expo never answered for within a day won't be answered: forget them.
      await deps.deletePendingBefore(new Date(now - TICKET_MAX_AGE_MS));
    } catch {
      log({ event: 'bookkeeping_failed' });
      return errorResponse(500, 'UPDATE_FAILED', 'The receipts could not be recorded.');
    }
    log({
      event: 'receipts',
      checked: receipts.size,
      removed: dead.size,
      ...(failures.length > 0 ? { failures: groupFailures(failures) } : {}),
    });
    return jsonResponse({ checked: receipts.size, removed: dead.size });
  }

  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
    if (!(await sameSecret(request.headers.get(SECRET_HEADER), deps.secret))) {
      return errorResponse(401, 'BAD_SECRET', 'This call is not allowed.');
    }
    const body = await readBody(request);
    if (body === null) {
      return errorResponse(
        422,
        'INVALID_INPUT',
        'Send { "post_id": "<uuid>" }, { "practice_id": "<uuid>" }, { "report_ids": ["<uuid>"] } or { "check_receipts": true }.',
      );
    }
    if (body.kind === 'post') return notifyPost(body.postId);
    if (body.kind === 'practice') return notifyPractice(body.practiceId);
    if (body.kind === 'reports') return notifyReports(body.reportIds);
    return checkReceipts();
  };
}
