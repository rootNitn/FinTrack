import { CC_DUE_SOON_DAYS, CC_UTILIZATION_THRESHOLDS, UtilizationLevel } from "./credit-cards.constants";

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export function round2(value: number): number {
  return Number((value || 0).toFixed(2));
}

/** Masks a card number, showing only the last 4 digits, e.g. `\u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 1234`. */
export function maskCardNumber(last4: string): string {
  return `\u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 ${last4}`;
}

export function utilizationPercent(outstanding: number, limit: number): number {
  if (limit <= 0) return 0;
  return round2((outstanding / limit) * 100);
}

/** Auto-accrual for a statement lacking an explicit rewardPointsEarned/cashbackEarned value —
 * `ratePercent` is "points/₹ per ₹100 of spend", so the math is identical to a percentage.
 * Returns 0 when the card has no configured rate (null/undefined), i.e. no silent accrual. */
export function accrueFromRate(spend: number, ratePercent: number | null | undefined): number {
  if (!ratePercent || spend <= 0) return 0;
  return round2(spend * (ratePercent / 100));
}

export function utilizationLevel(percent: number): UtilizationLevel {
  if (percent >= CC_UTILIZATION_THRESHOLDS.critical) return "CRITICAL";
  if (percent >= CC_UTILIZATION_THRESHOLDS.high) return "HIGH";
  if (percent >= CC_UTILIZATION_THRESHOLDS.moderate) return "MODERATE";
  return "LOW";
}

export function daysUntil(date: Date, reference: Date = new Date()): number {
  const start = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((end.getTime() - start.getTime()) / MS_PER_DAY);
}

export function isDueSoon(daysUntilDue: number): boolean {
  return daysUntilDue >= 0 && daysUntilDue <= CC_DUE_SOON_DAYS;
}

/**
 * The next payment due date implied by the card's billing-cycle config: the earliest `statement day +
 * payment-due days` (over the previous, current and next cycle) that is today or later. Looking
 * only at the *next* statement skipped a due date still in the future — e.g. statement on the 5th
 * with 20 days to pay, checked on the 10th, wrongly reported next month's 25th instead of this
 * month's.
 */
export function computeNextDueDate(statementDay: number, paymentDueDays: number, reference: Date = new Date()): Date {
  const lastDay = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const dueDateForCycle = (year: number, month: number) => {
    // Normalise month overflow (e.g. month 12 -> January of the next year) before clamping the day.
    const base = new Date(year, month, 1);
    const due = new Date(base.getFullYear(), base.getMonth(), Math.min(statementDay, lastDay(base.getFullYear(), base.getMonth())));
    due.setDate(due.getDate() + paymentDueDays);
    return due;
  };

  const today = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  for (const offset of [-1, 0, 1]) {
    const due = dueDateForCycle(reference.getFullYear(), reference.getMonth() + offset);
    if (due >= today) return due;
  }
  return dueDateForCycle(reference.getFullYear(), reference.getMonth() + 2);
}

/** Derives a statement's status from its due date and how much has been paid. */
export function deriveStatementStatus(totalDue: number, paidAmount: number, dueDate: Date, reference: Date = new Date()): "UNPAID" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" {
  if (paidAmount >= totalDue && totalDue > 0) return "PAID";
  if (dueDate.getTime() < reference.getTime()) return "OVERDUE";
  if (paidAmount > 0) return "PARTIALLY_PAID";
  return "UNPAID";
}
