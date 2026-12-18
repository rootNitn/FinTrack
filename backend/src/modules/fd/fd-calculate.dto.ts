import { z } from "zod";
import { FdCompoundingFrequency, FdDepositType } from "@prisma/client";
import { MAX_MONEY, MONEY_TOO_LARGE } from "../../utils/zod-helpers";

export const calculateFdSchema = z.object({
  principal: z.coerce.number().positive("Deposit amount must be positive").max(MAX_MONEY, MONEY_TOO_LARGE),
  fdType: z.enum(["REGULAR", "SENIOR"]).default("REGULAR"),
  bankId: z.string().uuid().optional(),
  interestRate: z.coerce.number().positive().max(20).optional(),
  depositType: z.nativeEnum(FdDepositType).default("CUMULATIVE"),
  // Upper bound keeps the per-year / per-payout breakdown loops finite (an unbounded value let a
  // single request allocate gigabytes). 36,500 covers 100 years even when expressed in days.
  tenureValue: z.coerce.number().positive().max(36500),
  tenureUnit: z.enum(["DAYS", "MONTHS", "YEARS"]).default("YEARS"),
  compounding: z.nativeEnum(FdCompoundingFrequency).default("QUARTERLY"),
});

export const ladderPlanSchema = z.object({
  totalAmount: z.coerce.number().positive("Total amount must be positive").max(MAX_MONEY, MONEY_TOO_LARGE),
  fdType: z.enum(["REGULAR", "SENIOR"]).default("REGULAR"),
  rungs: z
    .array(z.coerce.number().int().positive().max(100))
    .min(1)
    .max(20)
    .default([1, 2, 3, 5])
    .describe("Tenure in years for each ladder rung"),
});

export type CalculateFdInput = z.infer<typeof calculateFdSchema>;
export type LadderPlanInput = z.infer<typeof ladderPlanSchema>;
