import { RecurrenceInterval } from "@prisma/client";

/** Number of days in `year`-`month` (0-indexed month, matching `Date`'s convention). */
function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/**
 * Adds `months` calendar months to `date`, clamping the day-of-month to the last valid day of
 * the target month instead of letting it overflow into the following month (JS `Date`'s default
 * behavior). E.g. Jan 31 + 1 month -> Feb 28/29 (not Mar 3), Mar 31 + 1 month -> Apr 30 (not May 1).
 * Preserves the time-of-day.
 */
export function addMonthsClamped(date: Date, months: number): Date {
  const targetMonthIndex = date.getMonth() + months;
  const targetYear = date.getFullYear() + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const day = Math.min(date.getDate(), daysInMonth(targetYear, targetMonth));

  const result = new Date(date);
  result.setFullYear(targetYear, targetMonth, day);
  return result;
}

/**
 * Advances `date` by one WEEKLY/MONTHLY/YEARLY recurrence interval, using month-end-clamped
 * arithmetic for MONTHLY/YEARLY so a day-31 (or Feb-29) recurrence doesn't drift forward a few
 * days every cycle (e.g. Jan 31 -> Feb 28 -> Mar 28 instead of Jan 31 -> Mar 3 -> Apr 3 -> ...).
 */
export function addRecurrenceInterval(date: Date, interval: RecurrenceInterval): Date {
  if (interval === "WEEKLY") {
    const next = new Date(date);
    next.setDate(next.getDate() + 7);
    return next;
  }
  if (interval === "YEARLY") return addMonthsClamped(date, 12);
  return addMonthsClamped(date, 1); // MONTHLY
}

/**
 * The occurrence after `current`, counted from the template's original start date (`anchor`) rather
 * than from the previous occurrence. Stepping from the previous (already clamped) date makes a
 * day-31 schedule drift for good: Jan 31 -> Feb 28 -> Mar 28. Anchored, it recovers: Jan 31 ->
 * Feb 28 -> Mar 31 -> Apr 30.
 */
export function nextAnchoredOccurrence(anchor: Date, current: Date, interval: RecurrenceInterval): Date {
  if (interval === "WEEKLY") return addRecurrenceInterval(current, interval);
  const step = interval === "YEARLY" ? 12 : 1;
  const monthsElapsed = (current.getFullYear() - anchor.getFullYear()) * 12 + (current.getMonth() - anchor.getMonth());
  return addMonthsClamped(anchor, monthsElapsed + step);
}

export interface RecurringRecord {
  date: Date;
  isRecurring: boolean;
  recurrenceInterval: RecurrenceInterval | null;
  nextRecurrenceDate: Date | null;
}

export interface RecurringUpdate {
  date?: Date;
  isRecurring?: boolean;
  recurrenceInterval?: RecurrenceInterval | null;
}

const utcDay = (date: Date) => date.toISOString().slice(0, 10);

/**
 * The `nextRecurrenceDate` to store after an edit. It is recomputed only when the schedule itself
 * changed (start date, recurring flag or interval); otherwise the existing value is kept. The edit
 * forms always send the start date, so recomputing unconditionally would rewind an old template's
 * next run into the past and make the daily job back-fill a duplicate entry for every missed period.
 */
export function resolveNextRecurrenceOnUpdate(existing: RecurringRecord, update: RecurringUpdate): Date | null {
  const isRecurring = update.isRecurring ?? existing.isRecurring;
  const interval = update.recurrenceInterval ?? existing.recurrenceInterval;
  if (!isRecurring || !interval) return null;

  const scheduleChanged =
    (update.isRecurring !== undefined && update.isRecurring !== existing.isRecurring) ||
    (update.recurrenceInterval !== undefined && update.recurrenceInterval !== existing.recurrenceInterval) ||
    (update.date !== undefined && utcDay(update.date) !== utcDay(existing.date));

  if (!scheduleChanged && existing.nextRecurrenceDate) return existing.nextRecurrenceDate;
  return addRecurrenceInterval(update.date ?? existing.date, interval);
}

/** Projects a monthly recurring day-of-month (e.g. a SIP debit date) forward to its next
 *  occurrence on/after `from`, clamping to the last day of a shorter month instead of overflowing. */
export function nextMonthlyOccurrence(dayOfMonth: number, from: Date): Date {
  const buildCandidate = (year: number, month: number) =>
    new Date(year, month, Math.min(dayOfMonth, daysInMonth(year, month)));

  const candidate = buildCandidate(from.getFullYear(), from.getMonth());
  if (candidate < from) {
    const nextMonthIndex = from.getMonth() + 1;
    return buildCandidate(from.getFullYear() + Math.floor(nextMonthIndex / 12), ((nextMonthIndex % 12) + 12) % 12);
  }
  return candidate;
}
