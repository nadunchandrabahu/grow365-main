// ingest-study (SPEC R11; task 2.2). Apps Script posts one Sheet row at a time, signed with
// HMAC. The function validates it, upserts the study by date, and sets its cover:
// - from an uploaded file: returns a signed Storage upload URL; Apps Script uploads the Drive
//   file there, then calls again with action "finalise_cover";
// - otherwise from the page's og:image, copied into the study-covers bucket as <date>.<ext>.
// Answers { status, study_id, warnings[] }; errors are { error: { code, message } } with plain
// messages that Apps Script writes into the Sheet's Error column.
//
// Pure module: storage, database and network are injected (index.ts wires the real ones).
// Never log the request body, the secret or the signature.

import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { extractOgImage } from './og.ts';
import {
  COVER_TYPES,
  type CoverType,
  coverExtension,
  parseRequest,
  type UpsertRequest,
} from './payload.ts';
import { verifySignature } from './signature.ts';

export const MAX_COVER_BYTES = 5 * 1024 * 1024; // raised from 3 MB (2026-11-29)
const MAX_BODY_BYTES = 64 * 1024;

export type StudyRow = {
  id: string;
  study_date: string;
  title: string;
  express_url: string;
  scripture_ref: string | null;
  summary: string | null;
  is_published: boolean;
  source_row: number | null;
  cover_path: string | null;
};

export type StudyFields = Omit<StudyRow, 'id' | 'cover_path'>;

export type Warning = { code: string; message: string };

export type IngestDeps = {
  secret: string;
  nowSeconds: () => number;
  studies: {
    findByDate: (date: string) => Promise<StudyRow | null>;
    /** Insert or update by study_date; never touches cover_path. */
    upsert: (row: StudyFields) => Promise<{ id: string }>;
    setCoverPath: (date: string, path: string) => Promise<void>;
  };
  covers: {
    put: (path: string, bytes: Uint8Array, contentType: string) => Promise<void>;
    createSignedUpload: (path: string) => Promise<{ signedUrl: string }>;
    exists: (path: string) => Promise<boolean>;
  };
  /** GET a study page (only ever an allowed Adobe Express link). Throws when it can't. */
  fetchPage: (url: string) => Promise<string>;
  /** GET an image. Throws on network failure. */
  fetchImage: (url: string) => Promise<{ status: number; contentType: string; bytes: Uint8Array }>;
  log: (event: string, fields: Record<string, unknown>) => void;
};

const COMPARED_FIELDS = [
  'title',
  'express_url',
  'scripture_ref',
  'summary',
  'is_published',
  'source_row',
] as const;

const WARNINGS = {
  PAGE_UNREACHABLE:
    "The study page couldn't be opened, so no cover was copied. Check the link works, then sync again.",
  COVER_NOT_FOUND:
    'The study page has no preview image. Add a cover image in the form, or set one in Adobe Express.',
  COVER_DOWNLOAD_FAILED:
    "The page's preview image couldn't be downloaded. Sync again later, or add a cover image in the form.",
  COVER_TOO_LARGE:
    "The page's preview image is over 5 MB, so it wasn't copied. Add a smaller cover image in the form.",
  COVER_SAVE_FAILED: "The cover image couldn't be saved. Sync again in a few minutes.",
} as const;

function warning(code: keyof typeof WARNINGS): Warning {
  return { code, message: WARNINGS[code] };
}

export function createIngestHandler(deps: IngestDeps) {
  async function copyOgCover(date: string, pageUrl: string): Promise<Warning | null> {
    let html: string;
    try {
      html = await deps.fetchPage(pageUrl);
    } catch {
      return warning('PAGE_UNREACHABLE');
    }
    const imageUrl = extractOgImage(html, pageUrl);
    if (imageUrl === null) return warning('COVER_NOT_FOUND');

    let image: Awaited<ReturnType<IngestDeps['fetchImage']>>;
    try {
      image = await deps.fetchImage(imageUrl);
    } catch {
      return warning('COVER_DOWNLOAD_FAILED');
    }
    const type = image.contentType.split(';')[0]?.trim().toLowerCase() ?? '';
    if (image.status !== 200 || !(COVER_TYPES as readonly string[]).includes(type)) {
      return warning('COVER_DOWNLOAD_FAILED');
    }
    if (image.bytes.byteLength > MAX_COVER_BYTES) return warning('COVER_TOO_LARGE');

    const path = `${date}.${coverExtension(type as CoverType)}`;
    try {
      await deps.covers.put(path, image.bytes, type);
      await deps.studies.setCoverPath(date, path);
    } catch {
      return warning('COVER_SAVE_FAILED');
    }
    deps.log('cover_copied', { study_date: date, path });
    return null;
  }

  async function upsert(request: UpsertRequest): Promise<Response> {
    const existing = await deps.studies.findByDate(request.study_date);
    const fields: StudyFields = {
      study_date: request.study_date,
      title: request.title,
      express_url: request.express_url,
      scripture_ref: request.scripture_ref,
      summary: request.summary,
      is_published: request.is_published,
      source_row: request.source_row,
    };
    const changed =
      existing === null ? [] : COMPARED_FIELDS.filter((field) => existing[field] !== fields[field]);
    const status = existing === null ? 'created' : changed.length > 0 ? 'updated' : 'unchanged';

    let studyId = existing?.id ?? '';
    if (status !== 'unchanged') {
      studyId = (await deps.studies.upsert(fields)).id;
      deps.log(status === 'created' ? 'study_created' : 'study_updated', {
        study_date: request.study_date,
        ...(status === 'updated' ? { changed } : {}),
      });
    }

    if (request.cover === 'upload' && request.cover_type !== undefined) {
      const path = `${request.study_date}.${coverExtension(request.cover_type)}`;
      const { signedUrl } = await deps.covers.createSignedUpload(path);
      return jsonResponse({
        status: 'awaiting_cover',
        study_id: studyId,
        warnings: [],
        upload: { path, signed_url: signedUrl },
      });
    }

    const warnings: Warning[] = [];
    const needsCover =
      existing === null || existing.cover_path === null || changed.includes('express_url');
    if (needsCover) {
      const problem = await copyOgCover(request.study_date, request.express_url);
      if (problem !== null) warnings.push(problem);
    }
    return jsonResponse({ status, study_id: studyId, warnings });
  }

  async function finaliseCover(date: string, type: CoverType): Promise<Response> {
    const study = await deps.studies.findByDate(date);
    if (study === null) {
      return errorResponse(
        404,
        'STUDY_NOT_FOUND',
        "There's no study for that date yet. Sync the row first.",
      );
    }
    const path = `${date}.${coverExtension(type)}`;
    if (!(await deps.covers.exists(path))) {
      return errorResponse(
        422,
        'COVER_NOT_UPLOADED',
        "The cover image didn't arrive. Sync the row again.",
      );
    }
    await deps.studies.setCoverPath(date, path);
    deps.log('cover_uploaded', { study_date: date, path });
    return jsonResponse({ status: 'cover_saved', study_id: study.id, warnings: [] });
  }

  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');

    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
      return errorResponse(413, 'TOO_LARGE', 'The request is too large.');
    }

    const check = await verifySignature({
      secret: deps.secret,
      timestamp: request.headers.get('x-grow365-timestamp'),
      signature: request.headers.get('x-grow365-signature'),
      body,
      nowSeconds: deps.nowSeconds(),
    });
    if (!check.ok) {
      return check.code === 'STALE_TIMESTAMP'
        ? errorResponse(
            401,
            'STALE_TIMESTAMP',
            "The request is more than 5 minutes old. Check the computer's clock, then sync again.",
          )
        : errorResponse(
            401,
            'BAD_SIGNATURE',
            'The request signature is wrong. Check the shared secret in Script Properties.',
          );
    }

    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return errorResponse(422, 'INVALID_INPUT', 'The request was not understood.');
    }
    const parsed = parseRequest(json);
    if (!parsed.ok) return errorResponse(422, 'INVALID_INPUT', parsed.message);

    try {
      return parsed.value.action === 'upsert'
        ? await upsert(parsed.value)
        : await finaliseCover(parsed.value.study_date, parsed.value.cover_type);
    } catch {
      deps.log('save_failed', { study_date: parsed.value.study_date });
      return errorResponse(
        500,
        'SAVE_FAILED',
        "Grow365 couldn't save this study right now. Sync again in a few minutes.",
      );
    }
  };
}
