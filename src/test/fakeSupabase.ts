import type { AuthChangeEvent, Session } from '@supabase/supabase-js';

import type { AppSupabaseClient } from '@/lib/supabase';

type Listener = (event: AuthChangeEvent, session: Session | null) => void;

/** One recorded table read: the table, the selected columns and each filter call in order. */
export type SelectCall = {
  table: string;
  columns: string;
  filters: unknown[][];
  single: boolean;
};

/** A session with made-up values, for tests only. */
export function fakeSession(email = 'alice@test.local'): Session {
  return {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: 4_000_000_000,
    user: {
      id: '00000000-0000-4000-8000-00000000a11c',
      aud: 'authenticated',
      email,
      // An email account (task 1.3). Social accounts (task 6.1) have provider google/apple/facebook.
      app_metadata: { provider: 'email', providers: ['email'] },
      // Set at sign-up (task 1.3); Home greets with it (task 2.4).
      user_metadata: { display_name: 'Alice' },
      created_at: '2026-11-01T00:00:00Z',
    },
  };
}

/**
 * A session for an account made with Google, Apple or Facebook (task 6.1): Supabase Auth writes
 * the provider into app_metadata; the user metadata holds the provider's claims, not ours.
 */
export function fakeSocialSession(
  provider: 'google' | 'apple' | 'facebook',
  email = 'alice@test.local',
): Session {
  const session = fakeSession(email);
  return {
    ...session,
    user: {
      ...session.user,
      app_metadata: { provider, providers: [provider] },
      user_metadata: { full_name: 'Alice Social' },
    },
  };
}

/** An error shaped like supabase-js's AuthApiError (as captured from the local stack). */
export function fakeAuthError(code: string, status = 400, extra: Record<string, unknown> = {}) {
  return Object.assign(new Error(`server text for ${code}`), {
    name: 'AuthApiError',
    code,
    status,
    ...extra,
  });
}

/** supabase-js's shape for "no response at all". */
export function fakeNetworkError() {
  return Object.assign(new Error('Failed to fetch'), {
    name: 'AuthRetryableFetchError',
    status: 0,
  });
}

/**
 * Stands in for the Supabase client at the network boundary. Auth calls are jest mocks that
 * behave like supabase-js on success (including the auth events it emits); tests override them
 * with `mockResolvedValueOnce` for failures. `initialSession` undefined means the stored session
 * hasn't been read yet (no INITIAL_SESSION event).
 */
export function createFakeSupabase(initialSession: Session | null | undefined) {
  const listeners = new Set<Listener>();
  let current: Session | null = initialSession ?? null;

  const emit = (event: AuthChangeEvent, session: Session | null) => {
    current = session;
    listeners.forEach((listener) => listener(event, session));
  };

  const ok = <T>(data: T) => ({ data, error: null });

  const auth = {
    onAuthStateChange: jest.fn((listener: Listener) => {
      listeners.add(listener);
      if (initialSession !== undefined) {
        // supabase-js reports the stored session asynchronously after it has loaded it.
        void Promise.resolve().then(() => listener('INITIAL_SESSION', current));
      }
      return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
    }),
    startAutoRefresh: jest.fn(async () => {}),
    stopAutoRefresh: jest.fn(async () => {}),
    signInWithPassword: jest.fn(async ({ email }: { email: string; password: string }) => {
      const session = fakeSession(email);
      emit('SIGNED_IN', session);
      return ok({ session, user: session.user });
    }),
    signUp: jest.fn(async ({ email }: { email: string }) =>
      // Email confirmation is on: a user, but no session until the code is verified.
      ok({ session: null, user: { ...fakeSession(email).user, identities: [{}] } }),
    ),
    verifyOtp: jest.fn(async ({ email, type }: { email: string; token: string; type: string }) => {
      const session = fakeSession(email);
      emit(type === 'recovery' ? 'PASSWORD_RECOVERY' : 'SIGNED_IN', session);
      return ok({ session, user: session.user });
    }),
    resend: jest.fn(async () => ok({ user: null, session: null })),
    // Task 6.1: Google and Apple ID tokens; Facebook through the browser and a PKCE code.
    signInWithIdToken: jest.fn(
      async ({ provider }: { provider: 'google' | 'apple'; token: string; nonce?: string }) => {
        const session = fakeSocialSession(provider);
        emit('SIGNED_IN', session);
        return ok({ session, user: session.user });
      },
    ),
    signInWithOAuth: jest.fn(async ({ provider }: { provider: string }) =>
      ok({ provider, url: `https://project.supabase.test/auth/v1/authorize?provider=${provider}` }),
    ),
    exchangeCodeForSession: jest.fn(async (_code: string) => {
      const session = fakeSocialSession('facebook');
      emit('SIGNED_IN', session);
      return ok({ session, user: session.user });
    }),
    resetPasswordForEmail: jest.fn(async () => ok({})),
    updateUser: jest.fn(async () => {
      emit('USER_UPDATED', current);
      return ok({ user: current?.user ?? null });
    }),
    // Like supabase-js: scope `others` revokes the other sessions and keeps this one (no event).
    signOut: jest.fn(async (options?: { scope?: 'global' | 'local' | 'others' }) => {
      if (options?.scope !== 'others') emit('SIGNED_OUT', null);
      return { error: null };
    }),
  };

  // RPCs answer by name; tests replace entries in `rpcResults` or use mockResolvedValueOnce.
  const rpcResults: Record<string, { data: unknown; error: unknown }> = {
    health: { data: 'ok', error: null },
    home_studies: { data: [], error: null },
    // 6.1g: no special open and none coming, as on most days of the year.
    home_specials: { data: [], error: null },
    // Every tab mounts at once (native tabs, task 3.2), so the Journal tab always asks.
    list_journal_entries: { data: [], error: null },
    // 6.1o: Entries lists notes and "I did it"s together.
    journal_feed: { data: [], error: null },
    // My Studies (task 3.3) feeds the Journal tab's segment and the reader's bookmark toggle.
    my_library: { data: [], error: null },
    add_bookmark: { data: null, error: null },
    // 6.1h: no "I did it" yet, and today's not done (Home's cards and the reader ask).
    practice_status: {
      data: [{ practice_count: 0, done_today: false, today_study_id: null }],
      error: null,
    },
    // Lou's updates' "Did its today" (2026-12-15): a quiet week ending on 30 November (the
    // tests' usual today), nobody yet today.
    practice_totals: {
      data: ['24', '25', '26', '27', '28', '29', '30'].map((d) => ({
        day: `2026-11-${d}`,
        total: 0,
        is_today: d === '30',
      })),
      error: null,
    },
    // 6.1i: no unread posts anywhere, and marking a tab read works.
    group_unread_counts: { data: [], error: null },
    mark_group_read: { data: null, error: null },
    // 6.1ab: nothing reported or blocked yet (the tab bar and Profile ask on every screen).
    my_reports: { data: [], error: null },
    mark_reports_seen: { data: 0, error: null },
    my_blocked_people: { data: [], error: null },
    // 6.1ac: no blocked terms or sites unless a test adds them (forms ask as people type).
    content_rules: { data: [], error: null },
    check_links: { data: [], error: null },
    // 6.1an: nobody edits the everyone group's details unless a test says so.
    can_edit_group_details: { data: false, error: null },
    // 6.1ao: a new account, with both first-month name changes to make.
    name_change_status: {
      data: [{ allowed: true, changes_left: 2, next_change_at: null, first_month: true }],
      error: null,
    },
  };
  const rpc = jest.fn(async (name: string, args?: Record<string, unknown>) => {
    // 6.1aa: restore_account opens a closed account (NOT_CLOSED otherwise), like the server.
    if (name === 'restore_account' && !rpcResults[name]) {
      if (profileRow.closed_at == null) {
        return { data: null, error: { message: 'NOT_CLOSED', code: 'P0001' } };
      }
      profileRow.closed_at = null;
      profileRow.delete_after = null;
      return { data: 3, error: null };
    }
    // Task 6.1: accept_terms records the Terms (once) and the chosen name, like the server.
    if (name === 'accept_terms' && !rpcResults[name]) {
      if (profileRow.terms_accepted_at === null) {
        profileRow.terms_accepted_at = '2026-12-01T00:00:00Z';
        profileRow.display_name = String(args?.p_display_name ?? '').trim();
      }
      return { data: null, error: null };
    }
    return (
      rpcResults[name] ?? {
        data: null,
        error: { message: `no fake for rpc ${name}`, code: 'PGRST202' },
      }
    );
  });

  // Storage: public URLs as supabase-js builds them (no network); uploads and removes are
  // recorded jest mocks that succeed by default (task 5.1: avatars).
  const uploads = jest.fn(
    async (_bucket: string, path: string, _body: unknown, _options?: Record<string, unknown>) => ({
      data: { path } as unknown,
      error: null as unknown,
    }),
  );
  const removes = jest.fn(async (_bucket: string, paths: string[]) => ({
    data: paths.map((name) => ({ name })) as unknown,
    error: null as unknown,
  }));
  const storage = {
    from: (bucket: string) => ({
      getPublicUrl: (path: string) => ({
        data: { publicUrl: `https://storage.test/object/public/${bucket}/${path}` },
      }),
      upload: (path: string, body: unknown, options?: Record<string, unknown>) =>
        uploads(bucket, path, body, options),
      remove: (paths: string[]) => removes(bucket, paths),
    }),
  };

  // Edge Functions. delete-account answers like the real one on success (task 1.5; 6.1aa: with
  // `{ mode: 'close' }` it closes instead, 30 days from the tests' usual today).
  const functions = {
    invoke: jest.fn(async (_name: string, options?: { method?: string; body?: unknown }) => {
      const body = options?.body as { mode?: string } | undefined;
      return body?.mode === 'close'
        ? {
            data: { closed: true, deleteAfter: '2026-12-30T10:00:00.000Z' } as unknown,
            error: null as unknown,
          }
        : { data: { deleted: true } as unknown, error: null as unknown };
    }),
  };

  // Table deletes (owner-only RLS on the server): `from(table).delete().eq(column, value)`.
  const deletes = jest.fn(async (_table: string, _column: string, _value: unknown) => ({
    error: null as unknown,
  }));
  // Table reads (RLS on the server): `from(table).select(columns)` then any chain of filters, as
  // supabase-js builds them. Every call is recorded; `selectResults[table]` answers it (a value,
  // or a function of the call so a test can answer by filter). `maybeSingle()` returns the first
  // row or null, like PostgREST.
  const selectResults: Record<
    string,
    { data: unknown; error: unknown } | ((call: SelectCall) => { data: unknown; error: unknown })
  > = {
    // Every tab mounts at once, so the Groups tab (task 4.2) always asks.
    group_members: { data: [], error: null },
    groups: { data: [], error: null },
    // Profile asks whether the person is a moderator (task 4.4): by default they aren't. It also
    // reads the person's own row (task 5.1); `profileRow` holds it, and updates change it.
    profiles: () => ({ data: [{ ...profileRow }], error: null }),
    // Notification settings (task 5.3): none saved until an upsert writes `prefsRow.current`.
    notification_prefs: () => ({
      data: prefsRow.current ? [{ ...prefsRow.current }] : [],
      error: null,
    }),
  };
  /** The signed-in person's notification_prefs row, or null before they save any (task 5.3). */
  const prefsRow: { current: Record<string, unknown> | null } = { current: null };
  /** The signed-in person's profiles row, as the server would return it (task 5.1). */
  const profileRow: Record<string, unknown> = {
    is_moderator: false,
    display_name: 'Alice',
    avatar_path: null,
    timezone: 'UTC',
    theme: 'system',
    created_at: '2026-11-01T00:00:00Z',
    terms_accepted_at: '2026-11-01T00:00:00Z',
  };
  const selects = jest.fn(async (call: SelectCall) => {
    const answer = selectResults[call.table];
    const result =
      typeof answer === 'function'
        ? answer(call)
        : (answer ?? {
            data: null,
            error: { message: `no fake for table ${call.table}`, code: '42P01' },
          });
    if (!call.single || result.error) return result;
    const rows = Array.isArray(result.data) ? result.data : [];
    return { data: rows[0] ?? null, error: null };
  });
  const select = (table: string, columns: string) => {
    const call: SelectCall = { table, columns, filters: [], single: false };
    const builder = {
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        selects(call).then(resolve, reject),
    } as Record<string, unknown>;
    for (const method of ['eq', 'is', 'lt', 'or', 'ilike', 'order', 'range', 'limit', 'in']) {
      builder[method] = (...args: unknown[]) => {
        call.filters.push([method, ...args]);
        return builder;
      };
    }
    builder.maybeSingle = () => {
      call.single = true;
      return builder;
    };
    return builder;
  };
  // Table inserts (own-row RLS on the server, e.g. user_blocks): `from(table).insert(row)`.
  const inserts = jest.fn(async (_table: string, _row: unknown) => ({ error: null as unknown }));
  // Table updates (own-row RLS on the server): `from(table).update(patch).eq(…).select(…)
  // .maybeSingle()`. By default an update of `profiles` merges into `profileRow` and returns it,
  // like PostgREST with `return=representation`; tests replace `updateResults[table]` to fail.
  type UpdateCall = { table: string; patch: Record<string, unknown>; filters: unknown[][] };
  const updateResults: Record<string, (call: UpdateCall) => { data: unknown; error: unknown }> = {
    profiles: (call) => {
      Object.assign(profileRow, call.patch);
      return { data: { ...profileRow }, error: null };
    },
  };
  const updates = jest.fn(async (call: UpdateCall) => {
    const answer = updateResults[call.table];
    return answer
      ? answer(call)
      : { data: null, error: { message: `no fake for update ${call.table}`, code: '42P01' } };
  });
  const update = (table: string, patch: Record<string, unknown>) => {
    const call: UpdateCall = { table, patch, filters: [] };
    const builder = {
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        updates(call).then(resolve, reject),
    } as Record<string, unknown>;
    for (const method of ['eq', 'select', 'maybeSingle']) {
      builder[method] = (...args: unknown[]) => {
        call.filters.push([method, ...args]);
        return builder;
      };
    }
    return builder;
  };
  // Table upserts (own-row RLS on the server): `from(table).upsert(row, { onConflict })
  // .select(…).single()`. By default an upsert of `notification_prefs` merges into `prefsRow`
  // over the table's defaults and returns the row, like PostgREST; tests replace
  // `upsertResults[table]` to fail.
  type UpsertCall = {
    table: string;
    row: Record<string, unknown>;
    options?: Record<string, unknown>;
    filters: unknown[][];
  };
  const PREFS_DEFAULTS = {
    daily_reminder_enabled: false,
    daily_reminder_time: '07:00:00',
    group_messages: true,
    group_questions: true,
    group_prayer: true,
    group_practice: true,
  };
  const upsertResults: Record<string, (call: UpsertCall) => { data: unknown; error: unknown }> = {
    notification_prefs: (call) => {
      const time = call.row.daily_reminder_time;
      prefsRow.current = {
        ...PREFS_DEFAULTS,
        ...prefsRow.current,
        ...call.row,
        ...(typeof time === 'string' && time.length === 5
          ? { daily_reminder_time: `${time}:00` }
          : {}),
      };
      return { data: { ...prefsRow.current }, error: null };
    },
  };
  const upserts = jest.fn(async (call: UpsertCall) => {
    const answer = upsertResults[call.table];
    return answer
      ? answer(call)
      : { data: null, error: { message: `no fake for upsert ${call.table}`, code: '42P01' } };
  });
  const upsert = (
    table: string,
    row: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => {
    const call: UpsertCall = { table, row, options, filters: [] };
    const builder = {
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        upserts(call).then(resolve, reject),
    } as Record<string, unknown>;
    for (const method of ['select', 'single', 'maybeSingle']) {
      builder[method] = (...args: unknown[]) => {
        call.filters.push([method, ...args]);
        return builder;
      };
    }
    return builder;
  };
  const from = (table: string) => ({
    delete: () => ({ eq: (column: string, value: unknown) => deletes(table, column, value) }),
    insert: (row: unknown) => inserts(table, row),
    select: (columns: string) => select(table, columns),
    update: (patch: Record<string, unknown>) => update(table, patch),
    upsert: (row: Record<string, unknown>, options?: Record<string, unknown>) =>
      upsert(table, row, options),
  });

  // Realtime (task 4.3): `channel(name).on('postgres_changes', filter, handler).subscribe()`.
  // Tests call `realtime.emit(payload)` to deliver a change to every live handler whose table
  // and filter match, as the server would after its RLS check.
  type ChangeFilter = { event: string; schema: string; table: string; filter?: string };
  type ChangeHandler = (payload: Record<string, unknown>) => void;
  const live: { name: string; filter: ChangeFilter; handler: ChangeHandler }[] = [];
  const channels = jest.fn((name: string) => {
    const channel = {
      name,
      on: (_type: string, filter: ChangeFilter, handler: ChangeHandler) => {
        live.push({ name, filter, handler });
        return channel;
      },
      // Like the real client, reports SUBSCRIBED to a status callback once joined.
      subscribe: (onStatus?: (status: string) => void) => {
        if (onStatus) void Promise.resolve().then(() => onStatus('SUBSCRIBED'));
        return channel;
      },
    };
    return channel;
  });
  const removeChannel = jest.fn(async (channel: { name: string }) => {
    for (let i = live.length - 1; i >= 0; i -= 1) {
      if (live[i].name === channel.name) live.splice(i, 1);
    }
    return 'ok';
  });
  const realtime = {
    emit: (table: string, record: Record<string, unknown>) => {
      for (const entry of [...live]) {
        if (entry.filter.table !== table) continue;
        const match = /^(\w+)=eq\.(.+)$/.exec(entry.filter.filter ?? '');
        if (match && String(record[match[1]]) !== match[2]) continue;
        entry.handler({ eventType: 'INSERT', new: record, old: {} });
      }
    },
    /** How many change handlers are subscribed now. */
    count: () => live.length,
  };

  return {
    client: {
      auth,
      rpc,
      functions,
      storage,
      from,
      channel: channels,
      removeChannel,
    } as unknown as AppSupabaseClient,
    auth,
    /** Sends an auth event to the app, for tests that replace an auth method's success path. */
    emitAuth: emit,
    rpc,
    rpcResults,
    functions,
    deletes,
    inserts,
    updates,
    updateResults,
    uploads,
    removes,
    profileRow,
    prefsRow,
    upserts,
    upsertResults,
    channels,
    removeChannel,
    realtime,
    selects,
    selectResults,
    emit,
    listenerCount: () => listeners.size,
  };
}
