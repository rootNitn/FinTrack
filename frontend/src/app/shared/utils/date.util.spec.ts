import { endOfLocalDay, toLocalDateKey } from './date.util';

describe('date.util local-day helpers', () => {
  it('toLocalDateKey uses the local calendar day, zero-padded', () => {
    expect(toLocalDateKey(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
    expect(toLocalDateKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('endOfLocalDay is the last millisecond of that local day', () => {
    const end = endOfLocalDay(new Date(2026, 0, 31, 0, 0));
    expect([end.getFullYear(), end.getMonth(), end.getDate()]).toEqual([2026, 0, 31]);
    expect([end.getHours(), end.getMinutes(), end.getSeconds(), end.getMilliseconds()]).toEqual([23, 59, 59, 999]);
    // An entry made in the afternoon of the last day falls inside an inclusive "to" bound.
    expect(new Date(2026, 0, 31, 15, 0).getTime()).toBeLessThanOrEqual(end.getTime());
  });
});
