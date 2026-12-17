import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { groupsKeys } from '@/features/groups/api/groups';
import { isOfflineError } from '@/lib/errors';
import type { AppSupabaseClient } from '@/lib/supabase';
import { THEME_PREFERENCES, type ThemePreference } from '@/theme';

/**
 * The caller's own profile (SPEC §4, R8; task 5.1). Read and written under the profiles RLS:
 * a user sees and updates only their own row, and only name, avatar, theme and timezone.
 */

/** One query-key factory per feature (CLAUDE.md). */
export const profileKeys = {
  all: ['profile'] as const,
  mine: (userId: string) => [...profileKeys.all, 'mine', userId] as const,
  // 6.1ao: how many name changes are left, and when the next opens.
  nameChange: (userId: string) => [...profileKeys.all, 'name-change', userId] as const,
};

const PROFILE_COLUMNS =
  'display_name, avatar_path, timezone, theme, created_at, terms_accepted_at, closed_at, delete_after';

const profileRow = z.object({
  display_name: z.string(),
  avatar_path: z.string().nullable(),
  timezone: z.string(),
  // A theme this version doesn't know (one added by a newer app, 2026-12-04) reads as System,
  // so the profile still loads instead of failing.
  theme: z.enum(THEME_PREFERENCES).catch('system'),
  created_at: z.string(),
  // Null only for a Google, Apple or Facebook sign-up that hasn't accepted the Terms (task 6.1).
  // Optional so an older backend without the column still loads (treated as accepted).
  terms_accepted_at: z.string().nullable().optional(),
  // 6.1aa: set while the account is closed, waiting to be deleted.
  closed_at: z.string().nullable().optional(),
  delete_after: z.string().nullable().optional(),
});

export type MyProfile = {
  displayName: string;
  /** Path in the avatars bucket (`{user_id}/{uuid}.jpg`), or null for no photo. */
  avatarPath: string | null;
  /** Public URL of the photo, or null. */
  avatarUrl: string | null;
  /** The IANA timezone the server uses for this person's days (R1). */
  timezone: string;
  theme: ThemePreference;
  /** When the account was created (ISO instant). */
  createdAt: string;
  /** False only for a new social account that must accept the Terms first (task 6.1). */
  termsAccepted: boolean;
  /**
   * When a closed account will be deleted (ISO instant), or null while it's open (6.1aa). A closed
   * account sees only the account-closed screen until it's restored.
   */
  closedUntil: string | null;
};

export function avatarPublicUrl(client: AppSupabaseClient, path: string): string {
  return client.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

export function toMyProfile(row: unknown, avatarUrl: (path: string) => string): MyProfile {
  const parsed = profileRow.parse(row);
  return {
    displayName: parsed.display_name,
    avatarPath: parsed.avatar_path,
    avatarUrl: parsed.avatar_path ? avatarUrl(parsed.avatar_path) : null,
    timezone: parsed.timezone,
    theme: parsed.theme,
    createdAt: parsed.created_at,
    termsAccepted: parsed.terms_accepted_at !== null,
    closedUntil: parsed.closed_at ? (parsed.delete_after ?? null) : null,
  };
}

/** The profile row was not returned: RLS hid it, or it no longer exists. */
export class ProfileMissingError extends Error {
  constructor() {
    super('PROFILE_NOT_FOUND');
    this.name = 'ProfileMissingError';
  }
}

async function fetchMyProfile(client: AppSupabaseClient, userId: string): Promise<MyProfile> {
  const { data, error } = await client
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  if (data === null) throw new ProfileMissingError();
  return toMyProfile(data, (path) => avatarPublicUrl(client, path));
}

/** Offline won't fix itself in a second, so don't retry it; other failures get one retry. */
export function shouldRetryProfile(failures: number, error: unknown): boolean {
  return !isOfflineError(error) && failures < 1;
}

export function useMyProfile() {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: profileKeys.mine(userId),
    queryFn: () => fetchMyProfile(client, userId),
    enabled: session !== null,
    retry: shouldRetryProfile,
  });
}

type ProfilePatch = Partial<{
  display_name: string;
  avatar_path: string | null;
  theme: ThemePreference;
}>;

/**
 * Updates the caller's own row and returns it as saved (the server trims the name). An update
 * that RLS filtered out returns no row rather than an error, so that is treated as a failure.
 */
async function updateMyProfile(
  client: AppSupabaseClient,
  userId: string,
  patch: ProfilePatch,
): Promise<MyProfile> {
  const { data, error } = await client
    .from('profiles')
    .update(patch)
    .eq('id', userId)
    .select(PROFILE_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  if (data === null) throw new ProfileMissingError();
  return toMyProfile(data, (path) => avatarPublicUrl(client, path));
}

/** Best effort: a file left behind is removed with the account (R10), so failures are ignored. */
async function removeAvatarFile(client: AppSupabaseClient, path: string | null): Promise<void> {
  if (path === null) return;
  try {
    await client.storage.from('avatars').remove([path]);
  } catch {
    // Ignored on purpose (see above).
  }
}

/** A fresh, unguessable path inside the caller's folder (R8): `{user_id}/{uuid}.jpg`. */
export function newAvatarPath(userId: string, uuid: string = Crypto.randomUUID()): string {
  return `${userId}/${uuid}.jpg`;
}

function useProfileMutationBase() {
  const { client, session } = useAuth();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? 'signed-out';
  const saved = (profile: MyProfile) => {
    queryClient.setQueryData(profileKeys.mine(userId), profile);
    // Names and photos also show in groups (member lists, posts); refresh them in the background.
    void queryClient.invalidateQueries({ queryKey: groupsKeys.all });
  };
  const current = () => queryClient.getQueryData<MyProfile>(profileKeys.mine(userId));
  return { client, userId, saved, current };
}

export function useUpdateDisplayName() {
  const { client, userId, saved } = useProfileMutationBase();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (displayName: string) =>
      updateMyProfile(client, userId, { display_name: displayName }),
    onSuccess: saved,
    // A change used one up, and a refusal means the count here was out of date (6.1ao).
    onSettled: () => queryClient.invalidateQueries({ queryKey: profileKeys.nameChange(userId) }),
  });
}

const nameChangeRows = z
  .array(
    z.object({
      allowed: z.boolean(),
      changes_left: z.number(),
      next_change_at: z.string().nullable(),
      first_month: z.boolean(),
    }),
  )
  .length(1);

export type NameChangeStatus = {
  allowed: boolean;
  changesLeft: number;
  /** When the next change opens, while none is open. */
  nextChangeAt: string | null;
  /** The account's first 28 days, when two changes are allowed. */
  firstMonth: boolean;
};

/**
 * How often the name can change (6.1ao; SPEC R8): twice in an account's first 28 days, then once
 * every 40 days. The server decides (name_change_status, and the profiles trigger on every save);
 * this only words it on Edit profile.
 */
export function useNameChangeStatus() {
  const { client, session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  return useQuery({
    queryKey: profileKeys.nameChange(userId),
    enabled: session !== null,
    queryFn: async (): Promise<NameChangeStatus> => {
      const { data, error } = await client.rpc('name_change_status');
      if (error) throw error;
      const [row] = nameChangeRows.parse(data);
      return {
        allowed: row.allowed,
        changesLeft: row.changes_left,
        nextChangeAt: row.next_change_at,
        firstMonth: row.first_month,
      };
    },
    retry: shouldRetryProfile,
  });
}

/**
 * Uploads a prepared photo under a new path, points the profile at it, then removes the old file.
 * If the profile can't be updated, the new file is removed again so nothing is left orphaned.
 */
export function useSetAvatar() {
  const { client, userId, saved, current } = useProfileMutationBase();
  return useMutation({
    mutationFn: async (bytes: ArrayBuffer) => {
      const previous = current()?.avatarPath ?? null;
      const path = newAvatarPath(userId);
      const upload = await client.storage.from('avatars').upload(path, bytes, {
        contentType: 'image/jpeg',
        cacheControl: '31536000',
        upsert: false,
      });
      if (upload.error) throw upload.error;
      let profile: MyProfile;
      try {
        profile = await updateMyProfile(client, userId, { avatar_path: path });
      } catch (error) {
        await removeAvatarFile(client, path);
        throw error;
      }
      if (previous !== path) await removeAvatarFile(client, previous);
      return profile;
    },
    onSuccess: saved,
  });
}

export function useRemoveAvatar() {
  const { client, userId, saved, current } = useProfileMutationBase();
  return useMutation({
    mutationFn: async () => {
      const previous = current()?.avatarPath ?? null;
      const profile = await updateMyProfile(client, userId, { avatar_path: null });
      await removeAvatarFile(client, previous);
      return profile;
    },
    onSuccess: saved,
  });
}

/** Saves the theme choice to `profiles.theme` (R12; task 5.2). */
export function useSaveTheme() {
  const { client, userId, saved } = useProfileMutationBase();
  return useMutation({
    mutationFn: (theme: ThemePreference) => updateMyProfile(client, userId, { theme }),
    // One at a time, in order, so quick taps can't reach the server out of order.
    scope: { id: 'profile-theme' },
    onSuccess: saved,
  });
}

/**
 * Accepts the Terms for a new Google, Apple or Facebook account (task 6.1), with the name they
 * chose and this phone's timezone. The server records the time; once accepted it changes nothing.
 * Afterwards the profile is read again, and the route guards open the app.
 */
export function useAcceptTerms() {
  const { client, userId } = useProfileMutationBase();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ displayName, timezone }: { displayName: string; timezone?: string }) => {
      const { error } = await client.rpc('accept_terms', {
        p_display_name: displayName,
        p_timezone: timezone ?? 'UTC',
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileKeys.mine(userId) }),
  });
}
