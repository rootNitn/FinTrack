import { z } from "zod";
import { ExpenseCategory } from "@prisma/client";
import { withoutEmptyValues } from "../../utils/query-params";
import { MAX_MONEY, MONEY_TOO_LARGE } from "../../utils/zod-helpers";

export const expenseCategoryEnum = z.nativeEnum(ExpenseCategory);

export const upsertBudgetSchema = z.object({
  category: expenseCategoryEnum.nullable().optional(),
  month: z.coerce.number().min(1).max(12),
  year: z.coerce.number().min(2000).max(2100),
  amount: z.coerce.number().positive("Budget amount must be greater than 0").max(MAX_MONEY, MONEY_TOO_LARGE),
  familyMemberId: z.string().uuid().nullable().optional(),
});

export const budgetQuerySchema = withoutEmptyValues(
  z.object({
    month: z.coerce.number().int().min(1).max(12).optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
    familyMemberId: z.string().uuid().optional(),
  }),
);

export type UpsertBudgetInput = z.infer<typeof upsertBudgetSchema>;
