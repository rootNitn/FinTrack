import { z } from "zod";

const reportRange = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const fromBeforeTo = (value: { from?: Date; to?: Date }) => !value.from || !value.to || value.from <= value.to;
const fromBeforeToIssue = { message: "from must be before to" };

export const businessReportTypes = ["trial-balance", "profit-and-loss", "balance-sheet", "cash-flow", "general-ledger"] as const;

export const businessReportQuerySchema = reportRange.refine(fromBeforeTo, fromBeforeToIssue);

export const businessReportExportQuerySchema = reportRange
  .extend({ format: z.enum(["csv", "xlsx", "pdf"]).default("csv") })
  .refine(fromBeforeTo, fromBeforeToIssue);

export const businessReportExportParamsSchema = z.object({
  businessId: z.string().min(1),
  reportType: z.enum(businessReportTypes),
});

export type BusinessReportQuery = z.infer<typeof businessReportQuerySchema>;
