import { parseEnv, type RawEnv } from '@/lib/env';

const LOCAL: RawEnv = {
  EXPO_PUBLIC_SUPABASE_URL: 'http://10.0.2.2:54321',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_localtestkey',
  EXPO_PUBLIC_APP_ENV: 'local',
};

function problemsOf(raw: RawEnv) {
  const result = parseEnv(raw);
  if (result.ok) throw new Error('expected parseEnv to fail');
  return result.problems;
}

describe('parseEnv', () => {
  it('accepts the local stack settings', () => {
    expect(parseEnv(LOCAL)).toEqual({
      ok: true,
      env: {
        supabaseUrl: 'http://10.0.2.2:54321',
        supabasePublishableKey: 'sb_publishable_localtestkey',
        appEnv: 'local',
        googleWebClientId: null,
        googleIosClientId: null,
        sentryDsn: null,
      },
    });
  });

  it('accepts a cloud project over https and drops a trailing slash', () => {
    const result = parseEnv({
      EXPO_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co/',
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_cloudkey',
      EXPO_PUBLIC_APP_ENV: 'dev',
    });
    expect(result.ok && result.env.supabaseUrl).toBe('https://abcdefghijklmnopqrst.supabase.co');
  });

  it('names every missing variable', () => {
    expect(problemsOf({})).toEqual([
      { variable: 'EXPO_PUBLIC_SUPABASE_URL', message: 'is missing' },
      { variable: 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', message: 'is missing' },
      { variable: 'EXPO_PUBLIC_APP_ENV', message: 'must be one of local, dev, prod' },
    ]);
  });

  it('treats blank values as missing', () => {
    expect(problemsOf({ ...LOCAL, EXPO_PUBLIC_SUPABASE_URL: '  ' })).toEqual([
      { variable: 'EXPO_PUBLIC_SUPABASE_URL', message: 'is missing' },
    ]);
  });

  it('rejects a secret key with its own message', () => {
    expect(
      problemsOf({ ...LOCAL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc123' }),
    ).toEqual([
      {
        variable: 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
        message: 'is a secret key. Only the publishable key (sb_publishable_…) may be in the app',
      },
    ]);
  });

  it('rejects legacy JWT keys and anything else that is not a publishable key', () => {
    for (const key of ['eyJhbGciOiJIUzI1NiJ9.e30.sig', 'sb_temp_abc', 'publishable']) {
      expect(problemsOf({ ...LOCAL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key })).toEqual([
        {
          variable: 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
          message: 'must be a publishable key (starts with sb_publishable_)',
        },
      ]);
    }
  });

  it('rejects URLs that are not http or https', () => {
    for (const url of ['not a url', 'ftp://example.com', 'javascript:alert(1)']) {
      expect(problemsOf({ ...LOCAL, EXPO_PUBLIC_SUPABASE_URL: url })).toEqual([
        { variable: 'EXPO_PUBLIC_SUPABASE_URL', message: 'must be an http or https URL' },
      ]);
    }
  });

  it.each(['dev', 'prod'])('requires https when the app env is %s', (appEnv) => {
    expect(problemsOf({ ...LOCAL, EXPO_PUBLIC_APP_ENV: appEnv })).toEqual([
      {
        variable: 'EXPO_PUBLIC_SUPABASE_URL',
        message: `must use https when EXPO_PUBLIC_APP_ENV is ${appEnv}`,
      },
    ]);
  });

  it('rejects an unknown app env', () => {
    expect(problemsOf({ ...LOCAL, EXPO_PUBLIC_APP_ENV: 'staging' })).toEqual([
      { variable: 'EXPO_PUBLIC_APP_ENV', message: 'must be one of local, dev, prod' },
    ]);
  });

  it('never puts a value into a problem message', () => {
    const raw: RawEnv = {
      EXPO_PUBLIC_SUPABASE_URL: 'ftp://leaky-host.example',
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_DO_NOT_LEAK',
      EXPO_PUBLIC_APP_ENV: 'leaky-env',
    };
    const text = JSON.stringify(problemsOf(raw));
    expect(text).not.toContain('leaky');
    expect(text).not.toContain('DO_NOT_LEAK');
  });

  it('reads the optional Google client IDs (task 6.1): blank means not set up', () => {
    const result = parseEnv({
      ...LOCAL,
      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: ' 123456-abc.apps.googleusercontent.com ',
      EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '',
    });
    expect(result.ok && result.env.googleWebClientId).toBe('123456-abc.apps.googleusercontent.com');
    expect(result.ok && result.env.googleIosClientId).toBeNull();
  });

  it('reads the optional Sentry DSN (task 6.3): blank means crash reporting is off', () => {
    const dsn =
      'https://0123456789abcdef0123456789abcdef@o4500000000000000.ingest.us.sentry.io/4500000000000001';
    expect(parseEnv({ ...LOCAL, EXPO_PUBLIC_SENTRY_DSN: ` ${dsn} ` })).toMatchObject({
      ok: true,
      env: { sentryDsn: dsn },
    });
    expect(
      parseEnv({ ...LOCAL, EXPO_PUBLIC_SENTRY_DSN: 'https://abc123@o1.ingest.sentry.io/2' }),
    ).toMatchObject({ ok: true, env: { sentryDsn: 'https://abc123@o1.ingest.sentry.io/2' } });
    expect(parseEnv({ ...LOCAL, EXPO_PUBLIC_SENTRY_DSN: '' })).toMatchObject({
      ok: true,
      env: { sentryDsn: null },
    });
  });

  it('refuses something that isn’t a Sentry DSN, without echoing it', () => {
    for (const bad of [
      'http://abc@o1.ingest.sentry.io/2',
      'https://abc@evil.example.com/2',
      'sntrys_secret-looking-auth-token',
    ]) {
      const problems = problemsOf({ ...LOCAL, EXPO_PUBLIC_SENTRY_DSN: bad });
      expect(problems).toEqual([
        {
          variable: 'EXPO_PUBLIC_SENTRY_DSN',
          message: 'must be a Sentry DSN (https://…@….ingest.sentry.io/…)',
        },
      ]);
      expect(JSON.stringify(problems)).not.toContain(bad);
    }
  });

  it('refuses something that isn’t a Google client ID, naming only the variable', () => {
    expect(
      problemsOf({ ...LOCAL, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'GOCSPX-secret-looking-value' }),
    ).toEqual([
      {
        variable: 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID',
        message: 'must be a Google OAuth client ID (…apps.googleusercontent.com)',
      },
    ]);
  });
});
