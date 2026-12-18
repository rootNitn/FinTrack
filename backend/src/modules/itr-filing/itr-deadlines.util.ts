import { ItrDeadlines } from "./itr-filing.types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 24 * 60 * 60 * 1000;

/** Late fee u/s 234F: ₹1,000 when total income is up to ₹5 lakh, otherwise ₹5,000. */
const LATE_FEE_LOW_INCOME = 1000;
const LATE_FEE_STANDARD = 5000;
const LATE_FEE_INCOME_THRESHOLD = 500000;

function formatDate(date: Date): string {
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Sec 288B: amounts of tax/refund (and total income) are rounded to the nearest ₹10. */
export function roundToTen(value: number): number {
  const rounded = Math.sign(value) * Math.round(Math.abs(value) / 10) * 10;
  return rounded + 0; // normalises -0 to 0
}

/** Statutory filing windows for a non-audit individual: 31 July (original return, Sec 139(1)) and
 * 31 December (belated return, Sec 139(4)) of the assessment year's starting calendar year. The
 * CBDT sometimes extends these dates, so callers should present the result as guidance only. */
export function computeFilingDeadlines(assessmentYear: string, totalIncome: number, now: Date): ItrDeadlines | null {
  const match = /^(\d{4})-\d{2}$/.exec(assessmentYear);
  if (!match) return null;
  const year = Number(match[1]);

  const due = new Date(Date.UTC(year, 6, 31));
  const belated = new Date(Date.UTC(year, 11, 31));
  const dueLabel = formatDate(due);
  const belatedLabel = formatDate(belated);
  const lateFee = totalIncome <= LATE_FEE_INCOME_THRESHOLD ? LATE_FEE_LOW_INCOME : LATE_FEE_STANDARD;

  if (now.getTime() < due.getTime() + DAY_MS) {
    return {
      dueDate: dueLabel,
      belatedDeadline: belatedLabel,
      window: "ON_TIME",
      message: `File by ${dueLabel} to avoid the late fee and interest u/s 234A. The CBDT may extend this date.`,
    };
  }
  if (now.getTime() < belated.getTime() + DAY_MS) {
    return {
      dueDate: dueLabel,
      belatedDeadline: belatedLabel,
      window: "BELATED",
      message: `The due date (${dueLabel}) has passed. You can still file a belated return u/s 139(4) until ${belatedLabel}, with a late fee u/s 234F of ₹${lateFee.toLocaleString("en-IN")} and interest u/s 234A on any tax due.`,
    };
  }
  return {
    dueDate: dueLabel,
    belatedDeadline: belatedLabel,
    window: "UPDATED_RETURN_ONLY",
    message: `The belated-return window closed on ${belatedLabel}. You can now only file an updated return (ITR-U) u/s 139(8A), which attracts additional tax.`,
  };
}
