import {
  applyLiveTotal,
  liveTotal,
  toPracticeTotals,
} from '@/features/practice/api/practiceTotals';
import { formatCount, todayCaption, weekLabel } from '@/features/practice/components/DidItsToday';

// "Did its today" on Lou's updates (2026-12-15): the server's seven days → the card's numbers,
// live changes, and the words.
const rows = (totals: number[]) =>
  totals.map((total, i) => ({
    day: `2026-12-${String(9 + i).padStart(2, '0')}`,
    total,
    is_today: i === totals.length - 1,
  }));

describe('toPracticeTotals', () => {
  it('gives the seven days, today and the week added up', () => {
    const totals = toPracticeTotals(rows([1, 0, 4, 2, 0, 3, 7]));
    expect(totals.days).toHaveLength(7);
    expect(totals.today).toEqual({ day: '2026-12-15', total: 7, isToday: true });
    expect(totals.week).toBe(17);
  });

  it('refuses rows that aren’t days and counts', () => {
    expect(() => toPracticeTotals([])).toThrow();
    expect(() => toPracticeTotals([{ day: 'today', total: 1, is_today: true }])).toThrow();
    expect(() => toPracticeTotals([{ day: '2026-12-15', total: -1, is_today: true }])).toThrow();
    expect(() => toPracticeTotals([{ day: '2026-12-15', total: 1.5, is_today: true }])).toThrow();
    expect(() => toPracticeTotals(null)).toThrow();
  });
});

describe('applyLiveTotal', () => {
  const totals = toPracticeTotals(rows([1, 0, 4, 2, 0, 3, 7]));

  it('puts a new total for today into the number and the week', () => {
    const next = applyLiveTotal(totals, { day: '2026-12-15', total: 9 });
    expect(next.today.total).toBe(9);
    expect(next.week).toBe(19);
    expect(next.days[6]).toEqual({ day: '2026-12-15', total: 9, isToday: true });
    expect(totals.today.total).toBe(7); // not changed in place
  });

  it('moves an earlier day’s bar (a "Did it" deleted from the journal)', () => {
    const next = applyLiveTotal(totals, { day: '2026-12-11', total: 3 });
    expect(next.days[2]?.total).toBe(3);
    expect(next.today.total).toBe(7);
    expect(next.week).toBe(16);
  });

  it('leaves the numbers alone for a day outside the seven, or no change', () => {
    expect(applyLiveTotal(totals, { day: '2026-12-16', total: 5 })).toBe(totals); // UTC+14
    expect(applyLiveTotal(totals, { day: '2026-12-01', total: 5 })).toBe(totals);
    expect(applyLiveTotal(totals, { day: '2026-12-15', total: 7 })).toBe(totals);
  });

  it('takes only a day and a count from the wire', () => {
    expect(liveTotal.safeParse({ day: '2026-12-15', total: 3, updated_at: 'x' }).success).toBe(
      true,
    );
    expect(liveTotal.safeParse({ day: '15/12/2026', total: 3 }).success).toBe(false);
    expect(liveTotal.safeParse({ day: '2026-12-15', total: '3' }).success).toBe(false);
    expect(liveTotal.safeParse(undefined).success).toBe(false);
  });
});

describe('the words', () => {
  it('says what the number means, one or many, or invites the first', () => {
    expect(todayCaption(0)).toBe('Nobody yet today. Be the first.');
    expect(todayCaption(1)).toBe('person put a study into practice today');
    expect(todayCaption(42)).toBe('people put a study into practice today');
  });

  it('writes counts the phone’s way', () => {
    expect(formatCount(7)).toBe('7');
    expect(formatCount(1284)).toBe(new Intl.NumberFormat().format(1284));
  });

  it('reads the chart out day by day, today last', () => {
    const { days } = toPracticeTotals(rows([1, 0, 4, 2, 0, 3, 7]));
    expect(weekLabel(days, 'en-GB')).toBe(
      'Last 7 days: Wednesday 1, Thursday 0, Friday 4, Saturday 2, Sunday 0, Monday 3, today 7',
    );
  });
});
