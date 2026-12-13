import { z } from 'zod';

/**
 * Messages the study page may send to the app, only from the script the app injects
 * (.claude/rules/reader.md). The page is untrusted: anything that isn't exactly one of these
 * shapes is ignored, and extra fields are dropped.
 */

export const MAX_MESSAGE_LENGTH = 1024;

// The spike's 'scroll' and 'metrics' messages went with the Phase 0 reader spike (2026-12-13).
const readerMessage = z.discriminatedUnion('type', [
  // Task 2.5: the page has painted its first content (FIRST_CONTENT_SCRIPT), so the reader can
  // reveal it.
  z.object({ type: z.literal('content') }),
  // 2026-12-04: the reader tapped the page (TAP_SCRIPT), to show or hide the header and bar.
  z.object({ type: z.literal('tap') }),
  // 6.1f: whether the study's Practice section is on screen (SECTION_SCRIPT), which wakes the
  // bar's "I did it" button.
  z.object({ type: z.literal('section'), practice: z.boolean() }),
]);

export type ReaderMessage = z.infer<typeof readerMessage>;

export function parseReaderMessage(data: string): ReaderMessage | null {
  if (data.length === 0 || data.length > MAX_MESSAGE_LENGTH) return null;
  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    return null;
  }
  const result = readerMessage.safeParse(json);
  return result.success ? result.data : null;
}
