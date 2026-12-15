// Request bodies for ingest-study (SPEC R11), validated with zod. Messages are written for the
// content team: Apps Script copies them into the Sheet's Error column.
import { z } from 'npm:zod@4.6.7';

export const ALLOWED_HOSTS = ['express.adobe.com', 'new.express.adobe.com', 'spark.adobe.com'];
export const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type CoverType = (typeof COVER_TYPES)[number];

const LINK_MESSAGE =
  'The Adobe Express link must look like https://new.express.adobe.com/webpage/… (copy it from Share → Publish).';

/** HTTPS, an allowed host, /page/<id> or /webpage/<id>; query string and fragment removed. */
export function normaliseExpressUrl(
  raw: string,
): { ok: true; url: string } | { ok: false; message: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, message: LINK_MESSAGE };
  }
  const host = url.hostname.toLowerCase();
  const path = url.pathname.replace(/\/+$/, '');
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== '' ||
    !ALLOWED_HOSTS.includes(host) ||
    !/^\/(page|webpage)\/[A-Za-z0-9_-]+$/.test(path)
  ) {
    return { ok: false, message: LINK_MESSAGE };
  }
  return { ok: true, url: `https://${host}${path}` };
}

const optionalText = (max: number, message: string) =>
  z
    .string()
    .nullish()
    .transform((value) => (value ?? '').trim())
    .refine((value) => value.length <= max, { error: message })
    .transform((value) => (value === '' ? null : value));

const studyDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Study date must be a real date (YYYY-MM-DD).' })
  .refine(
    (value) => {
      const date = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    },
    { error: 'Study date must be a real date (YYYY-MM-DD).' },
  );

/**
 * The Form's "Special" answer (6.1g, SPEC R14). "No", "None", blank or a missing column is a daily
 * study (null); any other answer ("Christmas", "Easter", "Other", …) is a special's label.
 */
const special = z
  .string()
  .nullish()
  .transform((value) => (value ?? '').trim().replace(/\s+/g, ' '))
  .refine((value) => value.length <= 30, {
    error: 'Special must be "No" or a name of at most 30 characters.',
  })
  .transform((value) => (value === '' || /^no(ne)?$/i.test(value) ? null : value));

const coverType = z.enum(COVER_TYPES, {
  error: 'The cover image must be a JPEG, PNG or WebP file.',
});

const upsertSchema = z
  .object({
    action: z.literal('upsert'),
    study_date: studyDate,
    title: z
      .string({ error: 'Study name is required (at most 120 characters).' })
      .transform((value) => value.trim())
      .refine((value) => value.length >= 1 && value.length <= 120, {
        error: 'Study name is required (at most 120 characters).',
      }),
    express_url: z.string({ error: LINK_MESSAGE }),
    scripture_ref: optionalText(200, 'Scripture reference must be at most 200 characters.'),
    summary: optionalText(300, 'Short summary must be at most 300 characters.'),
    special,
    is_published: z.boolean().default(true),
    source_row: z
      .number()
      .int()
      .min(1, { error: 'The row number is invalid.' })
      .nullish()
      .transform((value) => value ?? null),
    cover: z.enum(['none', 'upload']).default('none'),
    cover_type: coverType.optional(),
  })
  .refine((value) => value.cover !== 'upload' || value.cover_type !== undefined, {
    error: 'The cover image must be a JPEG, PNG or WebP file.',
  });

const finaliseSchema = z.object({
  action: z.literal('finalise_cover'),
  study_date: studyDate,
  special,
  cover_type: coverType,
});

export type UpsertRequest = {
  action: 'upsert';
  study_date: string;
  title: string;
  express_url: string;
  scripture_ref: string | null;
  summary: string | null;
  /** null for a daily study; the special's label otherwise. */
  special: string | null;
  is_published: boolean;
  source_row: number | null;
  cover: 'none' | 'upload';
  cover_type?: CoverType;
};
export type FinaliseRequest = {
  action: 'finalise_cover';
  study_date: string;
  special: string | null;
  cover_type: CoverType;
};
export type IngestRequest = UpsertRequest | FinaliseRequest;

export function parseRequest(
  input: unknown,
): { ok: true; value: IngestRequest } | { ok: false; message: string } {
  if (typeof input !== 'object' || input === null) {
    return { ok: false, message: 'The request was not understood.' };
  }
  const action = (input as { action?: unknown }).action;

  if (action === 'finalise_cover') {
    const result = finaliseSchema.safeParse(input);
    return result.success
      ? { ok: true, value: result.data }
      : {
          ok: false,
          message: result.error.issues[0]?.message ?? 'The request was not understood.',
        };
  }
  if (action !== 'upsert') return { ok: false, message: 'The request was not understood.' };

  const result = upsertSchema.safeParse(input);
  if (!result.success) {
    return {
      ok: false,
      message: result.error.issues[0]?.message ?? 'The request was not understood.',
    };
  }
  const link = normaliseExpressUrl(result.data.express_url);
  if (!link.ok) return link;

  const { cover_type, ...rest } = result.data;
  const value: UpsertRequest = { ...rest, express_url: link.url };
  if (cover_type !== undefined) value.cover_type = cover_type;
  return { ok: true, value };
}

export function coverExtension(type: CoverType): 'jpg' | 'png' | 'webp' {
  return type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : 'webp';
}

/**
 * A study's cover name in the study-covers bucket: `<date>.<ext>` for a daily study (as
 * before), `<date>-<label>.<ext>` for a special, so the Christmas special and the daily study on
 * 25 December keep separate covers. The label part is lower case letters and digits joined by
 * dashes ("new-year"), or "special" when nothing is left (a label in another script).
 */
export function coverPath(date: string, special: string | null, type: CoverType): string {
  const extension = coverExtension(type);
  if (special === null) return `${date}.${extension}`;
  const slug = special
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${date}-${slug === '' ? 'special' : slug}.${extension}`;
}

/** Where Apps Script uploads a cover file; finalise then moves it to its own name. */
export function incomingCoverPath(date: string, special: string | null, type: CoverType): string {
  return `incoming/${coverPath(date, special, type)}`;
}

/**
 * Where a cover is kept: the name plus a version, `<date>-<version>.<ext>`, fresh for every cover
 * (bug, 2026-12-15). A replaced cover used to overwrite the same file, so its address never
 * changed and phones and the CDN kept showing the old picture.
 */
export function versionedCoverPath(
  date: string,
  special: string | null,
  type: CoverType,
  version: string,
): string {
  return `${coverPath(date, special, type).replace(/\.[a-z]+$/, '')}-${version}.${coverExtension(type)}`;
}
