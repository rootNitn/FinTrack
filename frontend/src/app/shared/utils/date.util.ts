/**
 * App-wide date formatting helpers. All date displays should go through these
 * instead of calling `.toLocaleDateString()`/`.toLocaleString()` directly, so
 * dates render consistently (e.g. "11 Aug 2026") regardless of browser locale.
 */
export function formatDate(value: string | Date | null | undefined, options?: Intl.DateTimeFormatOptions): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...options });
}

/** Compact date without the year, e.g. "11 Aug" — for dense table cells. */
export function formatDateShort(value: string | Date | null | undefined): string {
  return formatDate(value, { year: undefined });
}

/**
 * `YYYY-MM-DD` for the date's *local* calendar day. Use this (not `toISOString().slice(0, 10)`, which is
 * UTC) for "today" defaults and day keys — in timezones ahead of UTC (e.g. IST) the UTC form is a day
 * behind for the first hours of every morning.
 */
export function toLocalDateKey(date: Date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The last millisecond of the date's local calendar day — for an inclusive "to" bound in a date-range filter. */
export function endOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

/** Date with time, e.g. "11 Aug 2026, 3:45 pm". */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
