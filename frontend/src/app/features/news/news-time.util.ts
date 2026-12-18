import { formatDate } from '../../shared/utils/date.util';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Short relative time for a feed ("5 min ago", "3 h ago", "Yesterday"), falling back to a date for older items.
 * Future timestamps (clock skew between the publisher and this device) read as "just now".
 */
export function newsTimeAgo(value: string | Date | null | undefined, now: number = Date.now()): string {
  if (!value) return '';
  const time = (value instanceof Date ? value : new Date(value)).getTime();
  if (Number.isNaN(time)) return '';
  const elapsed = now - time;
  if (elapsed < MINUTE) return 'just now';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < 24 * HOUR) return `${Math.floor(elapsed / HOUR)} h ago`;
  if (elapsed < 48 * HOUR) return 'Yesterday';
  return formatDate(new Date(time), { year: undefined });
}
