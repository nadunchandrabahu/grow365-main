import { z } from 'zod';

/**
 * Unsaved journal writing kept on the phone (task 3.2, "local draft autosave"), so nothing is lost
 * when the app closes, the person goes back, or a save fails offline. Journal text is private
 * (R7), so drafts live in the same encrypted storage as the session (AES-GCM, key in
 * SecureStore), one record per account holding a slot per entry ('new' for an unsaved entry).
 * The text never reaches logs or error messages.
 */
export type JournalDraft = { body: string; studyId: string | null; savedAt: string };

/** How long typing pauses before the draft is written to the phone (a function so tests can stretch it). */
export function draftSaveDelayMs(): number {
  return 500;
}

/** The draft slot for an entry: its id, or 'new'. */
export type DraftSlot = string;
export const NEW_ENTRY_SLOT: DraftSlot = 'new';

export type DraftStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const draftSchema = z.object({
  body: z.string(),
  studyId: z.string().nullable(),
  savedAt: z.string(),
});
const draftMapSchema = z.record(z.string(), draftSchema);
type DraftMap = Record<DraftSlot, JournalDraft>;

/** Storage key names allow letters, digits, ".", "-" and "_" (encryptedStorage). */
export function draftStorageKey(userId: string): string {
  return `grow365.journal-drafts.${userId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

export type DraftStore = {
  get(slot: DraftSlot): Promise<JournalDraft | null>;
  set(slot: DraftSlot, draft: JournalDraft): Promise<void>;
  remove(slot: DraftSlot): Promise<void>;
  /** Every draft of this account (account deletion). */
  clear(): Promise<void>;
};

export function createDraftStore(storage: DraftStorage, userId: string): DraftStore {
  const key = draftStorageKey(userId);
  // One read-modify-write at a time, so quick edits can't overwrite each other.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  };

  async function read(): Promise<DraftMap> {
    try {
      const raw = await storage.getItem(key);
      if (raw === null) return {};
      const parsed = draftMapSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : {};
    } catch {
      return {};
    }
  }

  async function write(map: DraftMap): Promise<void> {
    if (Object.keys(map).length === 0) await storage.removeItem(key);
    else await storage.setItem(key, JSON.stringify(map));
  }

  return {
    get: (slot) => serial(async () => (await read())[slot] ?? null),
    set: (slot, draft) =>
      serial(async () => {
        const map = await read();
        map[slot] = draft;
        await write(map);
      }),
    remove: (slot) =>
      serial(async () => {
        const map = await read();
        if (!(slot in map)) return;
        delete map[slot];
        await write(map);
      }),
    clear: () => serial(() => storage.removeItem(key)),
  };
}

/** True when the draft says something different from what's saved (so it's worth keeping). */
export function draftDiffers(
  draft: Pick<JournalDraft, 'body' | 'studyId'>,
  saved: { body: string; studyId: string | null },
): boolean {
  return draft.body !== saved.body || draft.studyId !== saved.studyId;
}
