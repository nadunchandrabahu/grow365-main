import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { invalidateSafety } from '@/features/safety/api/safety';
import { isGroupLimitError, isOfflineError } from '@/lib/errors';
import type { AppSupabaseClient } from '@/lib/supabase';

/** One query-key factory per feature (CLAUDE.md). */
export const groupsKeys = {
  all: ['groups'] as const,
  mine: (userId: string) => [...groupsKeys.all, 'mine', userId] as const,
  discover: (userId: string, search: string) =>
    [...groupsKeys.all, 'discover', userId, search] as const,
  group: (userId: string, groupId: string) =>
    [...groupsKeys.all, 'group', userId, groupId] as const,
  // Task 4.3: a member's view of one group.
  members: (userId: string, groupId: string) =>
    [...groupsKeys.all, 'members', userId, groupId] as const,
  today: (userId: string, groupId: string) =>
    [...groupsKeys.all, 'today', userId, groupId] as const,
  // Every group's "read today", for when the user finishes a study.
  allToday: () => [...groupsKeys.all, 'today'] as const,
  feed: (userId: string, groupId: string) => [...groupsKeys.all, 'feed', userId, groupId] as const,
  // One tab of the feed (Discussion, Questions, Prayer); under `feed`, so a change refreshes all.
  feedTab: (userId: string, groupId: string, kind: string) =>
    [...groupsKeys.feed(userId, groupId), kind] as const,
  post: (userId: string, postId: string) => [...groupsKeys.all, 'post', userId, postId] as const,
  blocks: (userId: string) => [...groupsKeys.all, 'blocks', userId] as const,
  // 6.1an: whether the caller may change the group's name, description and picture.
  editsDetails: (userId: string, groupId: string) =>
    [...groupsKeys.all, 'edits-details', userId, groupId] as const,
  // Task 5.3: whether the caller has muted this group's notifications.
  muted: (userId: string, groupId: string) =>
    [...groupsKeys.all, 'muted', userId, groupId] as const,
  // 6.1f: one of the caller's own switches on their membership row (muted, notify_practice).
  // 6.1i: every group's unread counts, for the tiles, the tabs and the Groups tab's badge.
  unread: (userId: string) => [...groupsKeys.all, 'unread', userId] as const,
  // 6.1y: the caller's read marks in one group, taken once per visit (`visit`). Deliberately not
  // under `all`: refreshing every group query (blocking someone, a profile change) mustn't take
  // them again mid-visit, after the tab was marked read, which would turn every dot grey.
  readMarks: (userId: string, groupId: string, visit: string) =>
    ['group-read-marks', userId, groupId, visit] as const,
  // 6.1l: whether the caller may post in the everyone's group.
  poster: (userId: string, groupId: string) =>
    [...groupsKeys.all, 'poster', userId, groupId] as const,
  memberFlag: (userId: string, groupId: string, column: string) =>
    column === 'muted'
      ? groupsKeys.muted(userId, groupId)
      : ([...groupsKeys.all, 'member-flag', column, userId, groupId] as const),
};

/** R5 limits. The server checks every one of them too (SPEC §6). */
export const GROUP_LIMITS = {
  nameMin: 3,
  nameMax: 50,
  descriptionMax: 500,
  passwordMin: 6,
  // bcrypt reads only 72 bytes, so the server refuses longer passwords.
  passwordMax: 72,
  // 6.1z (2026-12-16): groups a person can own, down from 10.
  ownedMax: 5,
  membersMax: 200,
  reasonMax: 500,
  // R6: posts and replies.
  postMax: 2000,
  // R6: authors can edit for 15 minutes.
  editWindowMinutes: 15,
} as const;
export const DISCOVER_PAGE_SIZE = 30;
const GROUP_COLUMNS = 'id, name, description, has_password, member_count, image_path, everyone';

const groupRow = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string(),
  has_password: z.boolean(),
  member_count: z.number().int(),
  // 6.1c. Optional so a server without pictures yet still loads (read as no picture).
  image_path: z.string().nullable().optional(),
  // 6.1l. Optional so a server without it still loads (read as an ordinary group).
  everyone: z.boolean().optional(),
});
/**
 * Group roles (6.1b adds admin). A role this version doesn't know yet reads as a member, so a
 * newer server never breaks an older app.
 */
export const groupRoleSchema = z.enum(['owner', 'admin', 'member']).catch('member');

const membershipRow = z.object({
  role: groupRoleSchema,
  joined_at: z.string(),
  group: groupRow,
});

export type Group = {
  id: string;
  name: string;
  description: string;
  hasPassword: boolean;
  memberCount: number;
  /** The group's picture in the group-images bucket (`{group_id}/{uuid}.jpg`), or null (6.1c). */
  imagePath: string | null;
  /** Public URL of the picture, or null: shown as a cover and as thumbnails. */
  imageUrl: string | null;
  /**
   * The group every account is in, "Lou's updates" (6.1l, SPEC R16): read only, can't be left or
   * managed from the app, its members hidden. First in My groups, outlined.
   */
  everyone: boolean;
};
export type GroupRole = 'owner' | 'admin' | 'member';

/** The owner and admins run the group: name, description, password, members and posts (6.1b). */
export function managesGroup(role: GroupRole | null | undefined): boolean {
  return role === 'owner' || role === 'admin';
}
export type MyGroup = Group & { role: GroupRole; joinedAt: string };

/** Builds a picture's public URL from its path (the group-images bucket is public read). */
export type ImageUrl = (path: string) => string;

function toGroup(row: z.infer<typeof groupRow>, imageUrl: ImageUrl): Group {
  const imagePath = row.image_path ?? null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    hasPassword: row.has_password,
    memberCount: row.member_count,
    imagePath,
    imageUrl: imagePath ? imageUrl(imagePath) : null,
    everyone: row.everyone ?? false,
  };
}

export function toGroups(rows: unknown, imageUrl: ImageUrl): Group[] {
  return z
    .array(groupRow)
    .parse(rows)
    .map((row) => toGroup(row, imageUrl));
}

export function toMyGroups(rows: unknown, imageUrl: ImageUrl): MyGroup[] {
  return (
    z
      .array(membershipRow)
      .parse(rows)
      .map((row) => ({ ...toGroup(row.group, imageUrl), role: row.role, joinedAt: row.joined_at }))
      // The everyone's group first (6.1l); the rest keep the server's order (newest joined first).
      .sort((a, b) => Number(b.everyone) - Number(a.everyone))
  );
}

/** Public URL of a group picture. */
export function groupImagePublicUrl(client: AppSupabaseClient, path: string): string {
  return client.storage.from('group-images').getPublicUrl(path).data.publicUrl;
}

/** "1 member", "12 members". */
export function memberCountLabel(count: number): string {
  return count === 1 ? '1 member' : `${count} members`;
}

/**
 * The Discover search as a PostgREST `or` filter on name and description, or null for no search.
 * Two layers of escaping: LIKE's own wildcards (`%`, `_`, `\`) so they match literally, then
 * PostgREST's quoting (`"` and `\`) so commas, dots and brackets can't end the filter early.
 * `*` is PostgREST's wildcard and can't be escaped, so it's dropped from the search.
 */
export function discoverFilter(search: string): string | null {
  const term = search.replace(/\*/g, ' ').trim().replace(/\s+/g, ' ');
  if (term === '') return null;
  const like = `*${term.replace(/[\\%_]/g, (c) => `\\${c}`)}*`;
  const quoted = `"${like.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
  return `name.ilike.${quoted},description.ilike.${quoted}`;
}

/** Offline won't fix itself in a second, so don't retry it; other failures get one retry. */
export function shouldRetryGroups(failures: number, error: unknown): boolean {
  return !isOfflineError(error) && failures < 1;
}

export function useUserId() {
  const { session } = useAuth();
  return session?.user.id ?? 'signed-out';
}

async function fetchMyGroups(client: AppSupabaseClient, userId: string): Promise<MyGroup[]> {
  // group_members RLS shows the members of the caller's groups; the filter keeps their own rows.
  const { data, error } = await client
    .from('group_members')
    .select(`role, joined_at, group:groups!inner(${GROUP_COLUMNS})`)
    .eq('user_id', userId)
    .order('joined_at', { ascending: false });
  if (error) throw error;
  return toMyGroups(data, (path) => groupImagePublicUrl(client, path));
}

async function fetchDiscoverPage(
  client: AppSupabaseClient,
  userId: string,
  search: string,
  page: number,
): Promise<Group[]> {
  // Only groups the caller isn't in (2026-12-04, the human's request): embed the caller's own
  // membership and keep the groups where there is none, so paging and the empty state stay right.
  let query = client
    .from('groups')
    .select(`${GROUP_COLUMNS}, me:group_members!left(user_id)`)
    .eq('me.user_id', userId)
    .is('me', null);
  const filter = discoverFilter(search);
  if (filter) query = query.or(filter);
  const from = page * DISCOVER_PAGE_SIZE;
  const { data, error } = await query
    .order('member_count', { ascending: false })
    .order('name')
    .order('id')
    .range(from, from + DISCOVER_PAGE_SIZE - 1);
  if (error) throw error;
  return toGroups(data, (path) => groupImagePublicUrl(client, path));
}

async function fetchGroup(client: AppSupabaseClient, groupId: string): Promise<Group | null> {
  const { data, error } = await client
    .from('groups')
    .select(GROUP_COLUMNS)
    .eq('id', groupId)
    .maybeSingle();
  if (error) throw error;
  return data === null ? null : toGroups([data], (path) => groupImagePublicUrl(client, path))[0];
}

/** The groups the caller belongs to, most recently joined first. */
export function useMyGroups() {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: groupsKeys.mine(userId),
    queryFn: () => fetchMyGroups(client, userId),
    retry: shouldRetryGroups,
  });
}

/** Every group (R5), largest first, a page at a time; `search` matches name or description. */
export function useDiscoverGroups(search: string) {
  const { client } = useAuth();
  const userId = useUserId();
  return useInfiniteQuery({
    queryKey: groupsKeys.discover(userId, search.trim()),
    queryFn: ({ pageParam }) => fetchDiscoverPage(client, userId, search, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) =>
      lastPage.length < DISCOVER_PAGE_SIZE ? undefined : pages.length,
    // Keep the last results on screen while a new search loads, so typing doesn't flash a spinner.
    placeholderData: keepPreviousData,
    retry: shouldRetryGroups,
  });
}

/** One group; `null` when it doesn't exist (any signed-in user can read groups). */
export function useGroup(groupId: string, enabled = true) {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: groupsKeys.group(userId, groupId),
    queryFn: () => fetchGroup(client, groupId),
    enabled,
    retry: shouldRetryGroups,
  });
}

/**
 * Whether the caller may post updates in the everyone's group (6.1l): their own row in
 * group_posters, the list the server checks. Asked only there; anywhere else every member posts.
 */
export function useMayPostUpdates(groupId: string, enabled: boolean) {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: groupsKeys.poster(userId, groupId),
    queryFn: async () => {
      const { data, error } = await client
        .from('group_posters')
        .select('group_id')
        .eq('group_id', groupId)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      return data !== null;
    },
    enabled,
    retry: shouldRetryGroups,
  });
}

/**
 * Whether the caller may change the everyone group's name, description and picture (6.1an): the
 * two accounts the human named, once their address is confirmed. The server decides on every
 * change too. Asked only there; in other groups the owner and admins do this (their role).
 */
export function useCanEditGroupDetails(groupId: string, enabled: boolean) {
  const { client } = useAuth();
  const userId = useUserId();
  return useQuery({
    queryKey: groupsKeys.editsDetails(userId, groupId),
    queryFn: async () => {
      const { data, error } = await client.rpc('can_edit_group_details', { p_group_id: groupId });
      if (error) throw error;
      return data === true;
    },
    enabled,
    retry: shouldRetryGroups,
  });
}

export function invalidateGroups(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: groupsKeys.all });
}

export type CreateGroupInput = { name: string; description: string; password: string | null };

/** create_group (SPEC §6). Resolves with the new group's id; the caller becomes its owner. */
export function useCreateGroup() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, description, password }: CreateGroupInput): Promise<string> => {
      const { data, error } = await client.rpc('create_group', {
        p_name: name,
        p_description: description,
        p_password: password ?? undefined,
      });
      if (error) throw error;
      return z.string().uuid().parse(data);
    },
    onSuccess: () => invalidateGroups(queryClient),
    // 6.1z: the server counted more groups than the app knew of (started on another phone):
    // ask again, so New group turns to the limit.
    onError: (error) => {
      if (isGroupLimitError(error)) void invalidateGroups(queryClient);
    },
  });
}

const joinResult = z.enum(['JOINED', 'WRONG_PASSWORD', 'RATE_LIMITED']);
export type JoinResult = z.infer<typeof joinResult>;

/**
 * join_group (SPEC §6). A wrong password and the rate limit are results, not errors (the server
 * keeps the failed attempt). Already a member counts as joined.
 */
export function useJoinGroup() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      groupId,
      password,
    }: {
      groupId: string;
      password: string | null;
    }): Promise<JoinResult> => {
      const { data, error } = await client.rpc('join_group', {
        p_group_id: groupId,
        p_password: password ?? undefined,
      });
      if (error) {
        if (error.message === 'ALREADY_MEMBER') return 'JOINED';
        throw error;
      }
      return joinResult.parse(data);
    },
    onSuccess: (result) => (result === 'JOINED' ? invalidateGroups(queryClient) : undefined),
  });
}

export type ReportTarget = 'group' | 'post' | 'user';

/** report_content (SPEC §6). Reporting the same thing again while it's open is fine. */
export function useReport() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      targetType,
      targetId,
      reason,
    }: {
      targetType: ReportTarget;
      targetId: string;
      reason: string;
    }) => {
      const { error } = await client.rpc('report_content', {
        p_target_type: targetType,
        p_target_id: targetId,
        p_reason: reason,
      });
      if (error) throw error;
    },
    // 6.1ab: it shows in Profile → Your reports.
    onSuccess: () => invalidateSafety(queryClient),
  });
}
