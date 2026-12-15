// ingest-study entry point: wires the database, Storage and network into the pure handler.
// Called by Apps Script, not by users: verify_jwt = false (supabase/config.toml) and the request
// is authenticated by its HMAC signature. The secret comes from the function environment
// (INGEST_HMAC_SECRET; locally supabase/functions/.env, on cloud `supabase secrets set`).
// @supabase/server provides the admin client from the platform's secret key (never in code).
import { createSupabaseContext } from 'npm:@supabase/server@1.9.2';

import { createIngestHandler, type IngestDeps, MAX_COVER_BYTES, type StudyRow } from './handler.ts';

const BUCKET = 'study-covers';
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const COLUMNS =
  'id, study_date, title, express_url, scripture_ref, summary, special_label, is_published, source_row, cover_path';

/** Reads at most `limit` bytes; anything longer comes back as limit + 1 bytes (caller rejects it). */
async function readCapped(response: Response, limit: number): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total <= limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  const bytes = new Uint8Array(Math.min(total, limit + 1));
  let offset = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, bytes.byteLength - offset);
    bytes.set(part, offset);
    offset += part.byteLength;
    if (offset >= bytes.byteLength) break;
  }
  return bytes;
}

Deno.serve(async (request) => {
  const { data: ctx, error } = await createSupabaseContext(request.clone(), { auth: 'none' });
  if (error !== null) {
    console.error(
      JSON.stringify({ fn: 'ingest-study', event: 'context_failed', code: error.code }),
    );
    return Response.json(
      { error: { code: 'SAVE_FAILED', message: 'The server is not set up correctly.' } },
      { status: 500 },
    );
  }
  const admin = ctx.supabaseAdmin;

  const deps: IngestDeps = {
    secret: Deno.env.get('INGEST_HMAC_SECRET') ?? '',
    nowSeconds: () => Math.floor(Date.now() / 1000),
    studies: {
      // A date holds one daily study and any number of specials (6.1g), so the match on the label
      // (any case, as the unique index) is done here rather than with a SQL pattern.
      find: async (date, special) => {
        const { data, error: dbError } = await admin
          .from('studies')
          .select(COLUMNS)
          .eq('study_date', date);
        if (dbError) throw dbError;
        const rows = (data ?? []) as StudyRow[];
        return (
          rows.find((row) =>
            special === null
              ? row.special_label === null
              : row.special_label?.toLowerCase() === special.toLowerCase(),
          ) ?? null
        );
      },
      save: async (row, id) => {
        const query =
          id === null
            ? admin.from('studies').insert(row)
            : admin.from('studies').update(row).eq('id', id);
        const { data, error: dbError } = await query.select('id').single();
        if (dbError) throw dbError;
        return { id: (data as { id: string }).id };
      },
      setCoverPath: async (id, path) => {
        const { error: dbError } = await admin
          .from('studies')
          .update({ cover_path: path })
          .eq('id', id);
        if (dbError) throw dbError;
      },
    },
    covers: {
      put: async (path, bytes, contentType) => {
        const { error: storageError } = await admin.storage
          .from(BUCKET)
          .upload(path, bytes, { contentType, upsert: true, cacheControl: '3600' });
        if (storageError) throw storageError;
      },
      createSignedUpload: async (path) => {
        const { data, error: storageError } = await admin.storage
          .from(BUCKET)
          .createSignedUploadUrl(path, { upsert: true });
        if (storageError) throw storageError;
        return { signedUrl: data.signedUrl };
      },
      exists: async (path) => {
        // Listed by folder: incoming/<name> lives in incoming.
        const slash = path.lastIndexOf('/');
        const folder = slash < 0 ? '' : path.slice(0, slash);
        const name = path.slice(slash + 1);
        const { data, error: storageError } = await admin.storage
          .from(BUCKET)
          .list(folder, { search: name, limit: 10 });
        if (storageError) throw storageError;
        return (data ?? []).some((object) => object.name === name);
      },
      move: async (from, to) => {
        const { error: storageError } = await admin.storage.from(BUCKET).move(from, to);
        if (storageError) throw storageError;
      },
      remove: async (path) => {
        const { error: storageError } = await admin.storage.from(BUCKET).remove([path]);
        if (storageError) throw storageError;
      },
    },
    coverVersion: () => crypto.randomUUID().replaceAll('-', '').slice(0, 8),
    fetchPage: async (url) => {
      const response = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'user-agent': 'Grow365-ingest/1.0' },
      });
      if (!response.ok) throw new Error(`page ${response.status}`);
      const bytes = await readCapped(response, MAX_PAGE_BYTES);
      return new TextDecoder().decode(bytes);
    },
    fetchImage: async (url) => {
      // No redirects: an image link must not bounce the function to another (internal) address.
      const response = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'user-agent': 'Grow365-ingest/1.0' },
      });
      return {
        status: response.status,
        contentType: response.headers.get('content-type') ?? '',
        bytes: response.ok ? await readCapped(response, MAX_COVER_BYTES) : new Uint8Array(),
      };
    },
    log: (event, fields) => console.log(JSON.stringify({ fn: 'ingest-study', event, ...fields })),
  };

  return await createIngestHandler(deps)(request);
});
