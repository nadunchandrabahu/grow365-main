import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';
import { create } from 'zustand';

/**
 * The 20 seconds a study's Practice section needs before "I did it" wakes (6.1h, R13), in the
 * reader and on Home's cards. Time adds up across scrolls and visits, and it's kept on this phone
 * only, per account (the human's decisions, 2026-12-14). Just study ids, dates and milliseconds:
 * nothing personal. A failed read or write only means counting again, so errors are swallowed.
 *
 * The time belongs to the study on the day it's for this time (`practiceKey`), not to the study
 * itself: studies repeat every year (R1a), and when one comes round again it starts locked, with
 * no time on it (the human, 2026-12-16: "next year when these cards come around they are locked
 * and have to be started over"). Time saved before that, under the study id alone, is dropped.
 */
export const PRACTICE_READ_MS = 20_000;

/** How many studies are remembered; the ones touched longest ago go first. */
export const MAX_REMEMBERED = 100;

/** A study on the day it's for this time ("<study id>@2026-12-16"), the key its time is kept by. */
export function practiceKey(studyId: string, forDate: string): string {
  return `${studyId}@${forDate}`;
}

/** What practiceKey makes: anything else (time saved before 2026-12-16) is dropped. */
const PRACTICE_KEY = /^[^@]+@\d{4}-\d{2}-\d{2}$/;

/** Milliseconds counted per study and day (practiceKey), oldest touched first. */
export type PracticeReads = Readonly<Record<string, number>>;

/** Adds `ms` to a study's time, up to 20 seconds, and makes it the most recently touched. */
export function addReadTime(reads: PracticeReads, key: string, ms: number): PracticeReads {
  const before = reads[key] ?? 0;
  if (ms <= 0 || before >= PRACTICE_READ_MS) return reads;
  const next: Record<string, number> = {};
  for (const [id, value] of Object.entries(reads)) if (id !== key) next[id] = value;
  next[key] = Math.min(PRACTICE_READ_MS, before + ms);
  const ids = Object.keys(next);
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX_REMEMBERED))) delete next[id];
  return next;
}

/** How far along the 20 seconds a study is, from 0 to 1. */
export function practiceProgress(reads: PracticeReads, key: string): number {
  return Math.min(1, (reads[key] ?? 0) / PRACTICE_READ_MS);
}

export function isPracticeRead(reads: PracticeReads, key: string): boolean {
  return practiceProgress(reads, key) >= 1;
}

const savedReads = z.record(z.string(), z.number().nonnegative());

export function parsePracticeReads(raw: string | null): PracticeReads {
  if (raw === null) return {};
  try {
    const parsed = savedReads.safeParse(JSON.parse(raw));
    if (!parsed.success) return {};
    const reads: Record<string, number> = {};
    for (const [key, ms] of Object.entries(parsed.data)) {
      if (PRACTICE_KEY.test(key)) reads[key] = Math.min(ms, PRACTICE_READ_MS);
    }
    return reads;
  } catch {
    return {};
  }
}

const PREFIX = 'grow365-practice-reads-';

export async function loadPracticeReads(userId: string): Promise<PracticeReads> {
  try {
    return parsePracticeReads(await AsyncStorage.getItem(`${PREFIX}${userId}`));
  } catch {
    return {};
  }
}

export async function savePracticeReads(userId: string, reads: PracticeReads): Promise<void> {
  try {
    await AsyncStorage.setItem(`${PREFIX}${userId}`, JSON.stringify(reads));
  } catch {
    // The time is counted again next time; harmless.
  }
}

type ReadsState = {
  /** The account whose reads these are, or null before the first load. */
  userId: string | null;
  /** Whether the saved reads have been read back (until then, nothing is saved over them). */
  loaded: boolean;
  reads: PracticeReads;
  load: (userId: string) => Promise<void>;
  add: (userId: string, key: string, ms: number) => void;
};

/** This phone's reads for the signed-in account, shared by the reader and Home. */
export const usePracticeReadsStore = create<ReadsState>((set, get) => ({
  userId: null,
  loaded: false,
  reads: {},
  load: async (userId) => {
    if (get().userId === userId) return;
    set({ userId, loaded: false, reads: {} });
    const saved = await loadPracticeReads(userId);
    if (get().userId !== userId) return;
    // Time counted while it loaded is kept as well.
    let reads = saved;
    for (const [id, ms] of Object.entries(get().reads)) reads = addReadTime(reads, id, ms);
    set({ loaded: true, reads });
    if (reads !== saved) void savePracticeReads(userId, reads);
  },
  add: (userId, key, ms) => {
    if (get().userId !== userId) void get().load(userId);
    const before = get().reads;
    const reads = addReadTime(before, key, ms);
    if (reads === before) return;
    set({ reads });
    if (get().loaded) void savePracticeReads(userId, reads);
  },
}));
