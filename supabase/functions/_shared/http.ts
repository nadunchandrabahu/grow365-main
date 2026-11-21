// Shared JSON responses for every Edge Function (.claude/rules/supabase.md):
// success bodies are plain JSON; errors are { error: { code, message } } with a 4xx/5xx status.
// Codes are the UPPER_SNAKE_CASE codes listed in SPEC §6. Never put tokens, keys or request
// bodies with personal data into a message.

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };
const CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;

export type ErrorBody = { error: { code: string; message: string } };

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

export function errorResponse(status: number, code: string, message: string): Response {
  if (!Number.isInteger(status) || status < 400 || status > 599) {
    throw new RangeError(`errorResponse needs a 4xx or 5xx status, got ${status}`);
  }
  if (!CODE_PATTERN.test(code)) {
    throw new RangeError('errorResponse needs an UPPER_SNAKE_CASE code');
  }
  const body: ErrorBody = { error: { code, message } };
  return jsonResponse(body, status);
}
