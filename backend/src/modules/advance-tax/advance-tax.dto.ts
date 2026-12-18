import { z } from "zod";
import { MAX_MONEY, MONEY_TOO_LARGE } from "../../utils/zod-helpers";

export const advanceTaxInstallmentInputSchema = z.object({
  quarter: z.enum(["Q1", "Q2", "Q3", "Q4"]),
  paidAmount: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  paidDate: z.coerce.date().optional(),
});

export const calculateAdvanceTaxSchema = z.object({
  financialYearCode: z.string().min(1),
  estimatedTaxLiability: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  tdsAlreadyDeducted: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE).optional().default(0),
  installments: z.array(advanceTaxInstallmentInputSchema).max(4).optional().default([]),
  asOfDate: z.coerce.date().optional(),
});

export const listAdvanceTaxQuerySchema = z.object({
  financialYearCode: z.string().min(1).optional(),
});

export type CalculateAdvanceTaxInput = z.infer<typeof calculateAdvanceTaxSchema>;
