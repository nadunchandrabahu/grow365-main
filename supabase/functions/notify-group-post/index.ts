// notify-group-post entry point: wires the database (service role) and fetch into the pure
// handler. Called by the database through pg_net (trigger group_posts_notify_members,
// record_practice for an "I did it", trigger reports_notify_reporters (6.1ab), and the check-push-receipts cron job), not by users: verify_jwt = false (supabase/config.toml) and the
// shared secret is checked in the handler.
// Function secrets (locally supabase/functions/.env; on cloud `supabase secrets set`):
// NOTIFY_GROUP_POST_SECRET, and EXPO_ACCESS_TOKEN only if the Expo account requires push security.
// @supabase/server provides the admin client from the platform's secret key (never in code).
import { createSupabaseContext } from 'npm:@supabase/server@1.9.2';

import { chunks } from './expo.ts';
import { createNotifyGroupPostHandler, type DecidedReport, type GroupPost } from './handler.ts';
import { asPostKind, threadTab } from './recipients.ts';

// A group has up to 200 members; user-id lists go in the query string, so they're read 50 at a
// time to stay well under gateway URL limits (about 2 KB of ids per request).
const ID_CHUNK = 50;
async function inChunks<T>(ids: string[], read: (part: string[]) => Promise<T[]>): Promise<T[]> {
  const parts = await Promise.all(chunks(ids, ID_CHUNK).map(read));
  return parts.flat();
}

Deno.serve(async (request) => {
  const { data: ctx, error } = await createSupabaseContext(request.clone(), { auth: 'none' });
  if (error !== null) {
    console.error(
      JSON.stringify({ fn: 'notify-group-post', event: 'context_failed', code: error.code }),
    );
    return Response.json(
      { error: { code: 'LOOKUP_FAILED', message: 'The server is not set up correctly.' } },
      { status: 500 },
    );
  }
  const admin = ctx.supabaseAdmin;
  const fail = (what: string) => {
    throw new Error(`${what} lookup failed`);
  };

  const handler = createNotifyGroupPostHandler({
    secret: Deno.env.get('NOTIFY_GROUP_POST_SECRET') ?? '',
    accessToken: Deno.env.get('EXPO_ACCESS_TOKEN') || null,
    fetch: (input, init) => fetch(input, init),
    now: () => new Date(),
    getPost: async (id) => {
      const { data, error: e } = await admin
        .from('group_posts')
        .select('id, group_id, author_id, kind, parent_id, body, hidden_at, deleted_at')
        .eq('id', id)
        .maybeSingle();
      if (e) fail('post');
      if (!data) return null;
      // A reply opens its parent's tab (an "I did it" lives in Discussion).
      let tab = threadTab(asPostKind(data.kind));
      if (data.parent_id) {
        const parent = await admin
          .from('group_posts')
          .select('kind')
          .eq('id', data.parent_id)
          .maybeSingle();
        if (parent.error) fail('parent');
        tab = threadTab(asPostKind(parent.data?.kind));
      }
      const post: GroupPost = {
        id: data.id,
        groupId: data.group_id,
        authorId: data.author_id,
        kind: asPostKind(data.kind),
        tab,
        body: data.body,
        hidden: data.hidden_at !== null,
        deleted: data.deleted_at !== null,
        isReply: data.parent_id !== null,
      };
      return post;
    },
    getPracticePosts: async (practiceId) => {
      const { data, error: e } = await admin
        .from('group_posts')
        .select('id, group_id, author_id, body, hidden_at, deleted_at, removed_at')
        .eq('practice_id', practiceId)
        .eq('kind', 'practice');
      if (e) fail('practice');
      return (data ?? []).map((p): GroupPost => ({
        id: p.id,
        groupId: p.group_id,
        authorId: p.author_id,
        kind: 'practice',
        tab: 'message',
        body: p.body,
        hidden: p.hidden_at !== null,
        // A post removed by an admin before the queue got to it is gone too.
        deleted: p.deleted_at !== null || p.removed_at !== null,
      }));
    },
    getGroupName: async (groupId) => {
      const { data, error: e } = await admin
        .from('groups')
        .select('name')
        .eq('id', groupId)
        .maybeSingle();
      if (e) fail('group');
      return data?.name ?? '';
    },
    getAuthorName: async (userId) => {
      const { data, error: e } = await admin
        .from('profiles')
        .select('display_name')
        .eq('id', userId)
        .maybeSingle();
      if (e) fail('author');
      return data?.display_name ?? '';
    },
    getMembers: async (groupId) => {
      const { data, error: e } = await admin
        .from('group_members')
        .select('user_id, muted, notify_practice')
        .eq('group_id', groupId);
      if (e) fail('members');
      return (data ?? []).map((m) => ({
        userId: m.user_id,
        muted: m.muted,
        notifyPractice: m.notify_practice,
      }));
    },
    getPrefs: (userIds) =>
      inChunks(userIds, async (part) => {
        const { data, error: e } = await admin
          .from('notification_prefs')
          .select('user_id, group_messages, group_questions, group_prayer, group_practice')
          .in('user_id', part);
        if (e) fail('prefs');
        return (data ?? []).map((p) => ({
          userId: p.user_id,
          groupMessages: p.group_messages,
          groupQuestions: p.group_questions,
          groupPrayer: p.group_prayer,
          groupPractice: p.group_practice,
        }));
      }),
    getReports: (ids) =>
      inChunks(ids, async (part) => {
        const { data, error: e } = await admin
          .from('reports')
          .select('id, reporter_id, status, resolved_by, target_type, target_id, outcome')
          .in('id', part);
        if (e) fail('reports');
        return (data ?? []).map((r): DecidedReport => ({
          id: r.id,
          reporterId: r.reporter_id,
          open: r.status === 'open',
          decidedBy: r.resolved_by,
          targetType: r.target_type as DecidedReport['targetType'],
          targetId: r.target_id,
          outcome: r.outcome,
        }));
      }),
    getGroupManagers: async (groupId) => {
      const { data, error: e } = await admin
        .from('group_members')
        .select('user_id')
        .eq('group_id', groupId)
        .in('role', ['owner', 'admin']);
      if (e) fail('group managers');
      return (data ?? []).map((m) => m.user_id);
    },
    getReportUpdatesOff: (userIds) =>
      inChunks(userIds, async (part) => {
        const { data, error: e } = await admin
          .from('notification_prefs')
          .select('user_id')
          .eq('report_updates', false)
          .in('user_id', part);
        if (e) fail('report prefs');
        return (data ?? []).map((p) => p.user_id);
      }),
    getBlockersOf: (authorId, userIds) =>
      inChunks(userIds, async (part) => {
        const { data, error: e } = await admin
          .from('user_blocks')
          .select('blocker_id')
          .eq('blocked_id', authorId)
          .in('blocker_id', part);
        if (e) fail('blocks');
        return (data ?? []).map((b) => b.blocker_id);
      }),
    getTokens: (userIds) =>
      inChunks(userIds, async (part) => {
        const { data, error: e } = await admin
          .from('push_tokens')
          .select('user_id, expo_token, platform')
          .in('user_id', part);
        if (e) fail('tokens');
        return (data ?? []).map((t) => ({
          userId: t.user_id,
          token: t.expo_token,
          platform: t.platform === 'ios' || t.platform === 'android' ? t.platform : undefined,
        }));
      }),
    removeTokens: async (tokens) => {
      const { error: e } = await admin.from('push_tokens').delete().in('expo_token', tokens);
      if (e) fail('remove tokens');
    },
    savePending: async (tickets) => {
      const { error: e } = await admin
        .from('push_receipts_pending')
        .upsert(tickets.map((t) => ({ ticket_id: t.ticketId, expo_token: t.token })));
      if (e) fail('save tickets');
    },
    listPending: async (before) => {
      const { data, error: e } = await admin
        .from('push_receipts_pending')
        .select('ticket_id, expo_token')
        .lt('created_at', before.toISOString())
        .order('created_at')
        .limit(1000);
      if (e) fail('pending');
      return (data ?? []).map((t) => ({ ticketId: t.ticket_id, token: t.expo_token }));
    },
    deletePending: async (ticketIds) => {
      const { error: e } = await admin
        .from('push_receipts_pending')
        .delete()
        .in('ticket_id', ticketIds);
      if (e) fail('delete tickets');
    },
    deletePendingBefore: async (before) => {
      const { error: e } = await admin
        .from('push_receipts_pending')
        .delete()
        .lt('created_at', before.toISOString());
      if (e) fail('delete old tickets');
    },
  });
  return handler(request);
});
