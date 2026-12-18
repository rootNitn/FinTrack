import type { BackgroundJobResult } from "@prisma/client";
import { logger } from "../config/logger";
import { prisma } from "../config/prisma";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const DAILY = DAY + HOUR;

export const jobDefinitions = {
  marketRates: { label: "Market quotes", group: "quotes", maxGap: DAILY },
  news: { label: "Market news", group: "news", maxGap: 10 * HOUR },
  fdMaturity: { label: "Fixed deposit maturities", group: "reminders", maxGap: DAILY },
  sipReminder: { label: "SIP reminders", group: "reminders", maxGap: DAILY },
  fdPortfolio: { label: "Fixed deposit alerts", group: "reminders", maxGap: DAILY },
  cardDue: { label: "Credit card due dates", group: "reminders", maxGap: DAILY },
  expenseReminder: { label: "Recurring expense reminders", group: "reminders", maxGap: DAILY },
  budget: { label: "Budget alerts", group: "reminders", maxGap: DAILY },
  birthday: { label: "Birthday reminders", group: "reminders", maxGap: DAILY },
  appointment: { label: "Appointment reminders", group: "reminders", maxGap: DAILY },
  invoiceDue: { label: "Business invoice due dates", group: "reminders", maxGap: DAILY },
  insurance: { label: "Insurance renewals", group: "reminders", maxGap: DAILY },
  medication: { label: "Medication reminders", group: "reminders", maxGap: 30 * 60 * 1000 },
  recurringExpense: { label: "Recurring expenses", group: "admin", maxGap: DAILY },
  recurringIncome: { label: "Recurring income", group: "admin", maxGap: DAILY },
  recurringInvestment: { label: "Recurring investments", group: "admin", maxGap: DAILY },
  monthlySummary: { label: "Monthly summary", group: "admin", maxGap: 32 * DAY },
  investmentBenchmarks: { label: "Investment benchmarks", group: "admin", maxGap: DAILY },
  investmentPrices: { label: "Investment prices", group: "admin", maxGap: DAILY },
} as const;

export type BackgroundJobId = keyof typeof jobDefinitions;
export type PublicJobGroup = "quotes" | "news" | "reminders";

async function recordResult(jobId: BackgroundJobId, result: BackgroundJobResult) {
  const completedAt = new Date();
  const lastSuccessAt = result === "SUCCESS" ? completedAt : undefined;
  try {
    await prisma.backgroundJobStatus.upsert({
      where: { jobId },
      create: { jobId, result, completedAt, lastSuccessAt },
      update: { result, completedAt, lastSuccessAt },
    });
  } catch (err) {
    logger.error({ err, jobId }, "Could not record background job status");
  }
}

export function providerResult(succeeded: number, failed: number): BackgroundJobResult {
  return succeeded === 0 ? "FAILED" : failed > 0 ? "PARTIAL" : "SUCCESS";
}

export function batchResult(total: number, failed: number): BackgroundJobResult {
  return failed === 0 ? "SUCCESS" : providerResult(total - failed, failed);
}

export async function trackJob<T>(
  jobId: BackgroundJobId,
  run: () => Promise<T>,
  classify: (value: T) => BackgroundJobResult = () => "SUCCESS",
): Promise<T> {
  try {
    const value = await run();
    await recordResult(jobId, classify(value));
    return value;
  } catch (err) {
    await recordResult(jobId, "FAILED");
    throw err;
  }
}

export async function listJobStatus(group?: PublicJobGroup) {
  const jobs = (Object.keys(jobDefinitions) as BackgroundJobId[])
    .filter((id) => !group || jobDefinitions[id].group === group);
  const rows = await prisma.backgroundJobStatus.findMany({ where: { jobId: { in: jobs } } });
  const byJobId = new Map(rows.map((row) => [row.jobId, row]));
  const now = Date.now();
  return jobs.map((id) => {
    const row = byJobId.get(id);
    const definition = jobDefinitions[id];
    return {
      id,
      label: definition.label,
      result: row?.result ?? null,
      lastCompletedAt: row?.completedAt ?? null,
      lastSuccessAt: row?.lastSuccessAt ?? null,
      overdue: row ? now - row.completedAt.getTime() > definition.maxGap : false,
    };
  });
}
