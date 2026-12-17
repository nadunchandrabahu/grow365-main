import type { Href } from 'expo-router';
import { create } from 'zustand';

import type { JournalFilter } from '@/features/journal/api/journal';
import type { JournalSegment } from '@/features/journal/components/JournalScreen';

/** The Journal tab. */
export const JOURNAL_HREF = '/journal' as Href;

type JournalView = {
  segment: JournalSegment;
  filter: JournalFilter;
  setSegment: (segment: JournalSegment) => void;
  setFilter: (filter: JournalFilter) => void;
  /** Profile's "Put into practice" (6.1aj): Entries, showing only the "Did it"s. */
  showDidIts: () => void;
  /** As the tab first opens: all entries. */
  reset: () => void;
};

/**
 * Which part of the Journal tab shows (6.1aj): the segment and the filter chips. Kept here, not in
 * the screen, so another tab can open the journal at its "Did it"s; the tab stays mounted, so a
 * route parameter would only work once. AuthProvider puts it back to the start at sign-out.
 */
export const useJournalView = create<JournalView>((set) => ({
  segment: 'entries',
  filter: 'all',
  setSegment: (segment) => set({ segment }),
  setFilter: (filter) => set({ filter }),
  showDidIts: () => set({ segment: 'entries', filter: 'practice' }),
  reset: () => set({ segment: 'entries', filter: 'all' }),
}));
