import { z } from "zod";
import { looseBoolean, MAX_MONEY, MONEY_TOO_LARGE } from "../../utils/zod-helpers";
import { dateQueryParam, withoutEmptyValues } from "../../utils/query-params";
import { IncomeSource, RecurrenceInterval } from "@prisma/client";

export const incomeSourceEnum = z.nativeEnum(IncomeSource);
export const recurrenceIntervalEnum = z.nativeEnum(RecurrenceInterval);

export const createIncomeSchema = z
  .object({
    date: z.coerce.date().refine((date) => date <= new Date(), "Income date cannot be in the future"),
    source: incomeSourceEnum,
    amount: z.coerce.number().positive("Amount must be greater than 0").max(MAX_MONEY, MONEY_TOO_LARGE),
    description: z.string().max(500).optional(),
    bankAccountId: z.string().uuid().optional(),
    familyMemberId: z.string().uuid().nullable().optional(),
    isRecurring: looseBoolean().optional().default(false),
    recurrenceInterval: recurrenceIntervalEnum.optional(),
    recurrenceEndDate: z.coerce.date().optional(),
    // When a same-day/amount/source income entry already exists, create() rejects with 409 unless
    // this is set — the frontend re-submits with force:true after the user confirms "add anyway".
    force: looseBoolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.isRecurring && !data.recurrenceInterval) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "recurrenceInterval is required when isRecurring is true",
        path: ["recurrenceInterval"],
      });
    }
  });

export const updateIncomeSchema = z.object({
  date: z.coerce.date().refine((date) => date <= new Date(), "Income date cannot be in the future").optional(),
  source: incomeSourceEnum.optional(),
  amount: z.coerce.number().positive("Amount must be greater than 0").max(MAX_MONEY, MONEY_TOO_LARGE).optional(),
  description: z.string().max(500).optional(),
  bankAccountId: z.string().uuid().optional(),
  familyMemberId: z.string().uuid().nullable().optional(),
  isRecurring: looseBoolean().optional(),
  recurrenceInterval: recurrenceIntervalEnum.optional(),
  recurrenceEndDate: z.coerce.date().optional(),
});

export const incomeListQuerySchema = withoutEmptyValues(
  z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortDir: z.enum(["asc", "desc"]).optional(),
    source: incomeSourceEnum.optional(),
    bankAccountId: z.string().uuid().optional(),
    familyMemberId: z.string().uuid().optional(),
    from: dateQueryParam.optional(),
    to: dateQueryParam.optional(),
  }),
);

export type CreateIncomeInput = z.infer<typeof createIncomeSchema>;
export type UpdateIncomeInput = z.infer<typeof updateIncomeSchema>;
