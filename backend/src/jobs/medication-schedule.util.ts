const MINUTES_PER_DAY = 24 * 60;

/** How often the scheduler runs the medication job; also the width of the "is this dose due?" window. */
export const MEDICATION_REMINDER_TICK_MINUTES = 5;

/** Wall-clock date (`YYYY-MM-DD`) and minutes since midnight of `now` in `timeZone`. */
export function zonedClock(now: Date, timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    minutes: Number(part("hour")) * 60 + Number(part("minute")),
  };
}

function timeToMinutes(time: string): number | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * A dose is due once its scheduled time has been reached and not more than one tick ago, i.e. in
 * `[scheduled, scheduled + tick)`. Each scheduled time therefore falls into exactly one tick (the
 * previous `|diff| < 5` test on a 10-minute tick never matched times such as 08:05), and wraps
 * correctly around midnight.
 */
export function isDoseDue(scheduledTime: string, nowMinutes: number, tickMinutes = MEDICATION_REMINDER_TICK_MINUTES): boolean {
  const scheduled = timeToMinutes(scheduledTime);
  if (scheduled === null) return false;
  const elapsed = (((nowMinutes - scheduled) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return elapsed < tickMinutes;
}
