/** `YYYY-MM` in the server's local time, the same basis the dashboard's month-to-date KPIs use. */
export function localMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * The last `count` calendar months ending with the current one, oldest first.
 * Built from the 1st of each month so a 31st never overflows into the following month.
 */
export function trailingMonths(count: number, now = new Date()): Array<{ key: string; start: Date }> {
  return Array.from({ length: count }, (_, index) => {
    const start = new Date(now.getFullYear(), now.getMonth() - (count - 1 - index), 1);
    return { key: localMonthKey(start), start };
  });
}
