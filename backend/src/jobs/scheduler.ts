import cron from "node-cron";
import { env } from "../config/env";
import { logger } from "../config/logger";
import { BackgroundJobId, batchResult, jobDefinitions, trackJob } from "./job-status";
import { runFdMaturityCheck } from "./fd-maturity.job";
import { runSipReminderCheck } from "./sip-reminder.job";
import { runMonthlySummaryJob } from "./monthly-summary.job";
import { runRecurringExpenseGeneration } from "./recurring-expense.job";
import { runRecurringIncomeGeneration } from "./recurring-income.job";
import { runRecurringInvestmentGeneration } from "./recurring-investment.job";
import { runFdPortfolioNotifications } from "./fd-portfolio-notifications.job";
import { runCreditCardDueReminderCheck } from "./credit-card-due-reminder.job";
import { runRecurringExpenseReminderCheck } from "./recurring-expense-reminder.job";
import { runBudgetExceededCheck } from "./budget-exceeded.job";
import { runBirthdayReminderCheck } from "./birthday-reminder.job";
import { runMarketRatesRefresh } from "./market-rates-refresh.job";
import { runNewsRefresh } from "./news-refresh.job";
import { runInvestmentComparisonLiveRefresh } from "./investment-comparison-live-refresh.job";
import { runInvestmentPriceRefresh } from "./investment-price-refresh.job";
import { runMedicationReminderCheck } from "./medication-reminder.job";
import { MEDICATION_REMINDER_TICK_MINUTES } from "./medication-schedule.util";
import { runAppointmentReminderCheck } from "./appointment-reminder.job";
import { runBusinessInvoiceDueCheck } from "./business-invoice-due.job";
import { runInsuranceRenewalCheck } from "./insurance-renewal.job";

type ScheduledJob = [id: BackgroundJobId, run: () => Promise<unknown>, recordsOwnStatus?: boolean];

function batchJob(id: BackgroundJobId, run: () => Promise<{ total: number; failed: number }>): ScheduledJob {
  return [id, () => trackJob(id, run, ({ total, failed }) => batchResult(total, failed)), true];
}

/**
 * Registers a cron expression that runs the given jobs in the business timezone (`APP_TIMEZONE`).
 * Jobs run independently: a job that throws synchronously or rejects is logged and never prevents
 * the others in the same group from running or leaves an unhandled rejection behind.
 */
function schedule(expression: string, jobs: ScheduledJob[]) {
  cron.schedule(
    expression,
    () => {
      for (const [id, run, recordsOwnStatus] of jobs) {
        Promise.resolve()
          .then(() => recordsOwnStatus ? run() : trackJob(id, run))
          .catch((err) => logger.error({ err, id }, `${jobDefinitions[id].label} job failed`));
      }
    },
    { timezone: env.APP_TIMEZONE },
  );
}

/** Registers all recurring background jobs. Called once on server startup. */
export function startScheduledJobs() {
  // Daily at 07:00 — FD maturity, SIP due, EMI/insurance due, budget exceeded, birthday reminders.
  schedule("0 7 * * *", [
    ["fdMaturity", runFdMaturityCheck],
    ["sipReminder", runSipReminderCheck],
    ["fdPortfolio", runFdPortfolioNotifications],
    ["cardDue", runCreditCardDueReminderCheck],
    ["expenseReminder", runRecurringExpenseReminderCheck],
    ["budget", runBudgetExceededCheck],
    ["birthday", runBirthdayReminderCheck],
    ["appointment", runAppointmentReminderCheck],
    ["invoiceDue", runBusinessInvoiceDueCheck],
    ["insurance", runInsuranceRenewalCheck],
  ]);

  // Medication reminders are time-of-day specific, so they run on a short tick instead of once daily.
  schedule(`*/${MEDICATION_REMINDER_TICK_MINUTES} * * * *`, [batchJob("medication", runMedicationReminderCheck)]);

  // Daily at 06:30 — generate the next occurrence of due recurring expenses/income/investments.
  schedule("30 6 * * *", [
    batchJob("recurringExpense", runRecurringExpenseGeneration),
    batchJob("recurringIncome", runRecurringIncomeGeneration),
    batchJob("recurringInvestment", runRecurringInvestmentGeneration),
  ]);

  // 1st of every month at 06:00 — monthly snapshot + summary notification.
  schedule("0 6 1 * *", [["monthlySummary", runMonthlySummaryJob]]);

  // Every 2 hours from 06:00 to 22:00 — pull fresh market/finance headlines (also pruned to the retention window).
  schedule("0 6-22/2 * * *", [["news", runNewsRefresh, true]]);

  // Daily at 18:00 (after Indian markets close) — refresh Nifty/Sensex/Bank Nifty/Gold/Silver rates.
  schedule("0 18 * * *", [["marketRates", runMarketRatesRefresh, true]]);

  // Daily at 18:15 — refresh live trailing-CAGR rates used by the Investment Comparison tool.
  schedule("15 18 * * *", [["investmentBenchmarks", runInvestmentComparisonLiveRefresh, true]]);

  // Daily at 18:30 — refresh currentNav/currentValue for imported Stock/Mutual Fund holdings.
  schedule("30 18 * * *", [["investmentPrices", runInvestmentPriceRefresh, true]]);

  logger.info({ timezone: env.APP_TIMEZONE }, "⏰ Scheduled background jobs registered");
}
