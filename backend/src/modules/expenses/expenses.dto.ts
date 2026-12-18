import { z } from "zod";
import { looseBoolean, MAX_MONEY, MONEY_TOO_LARGE } from "../../utils/zod-helpers";
import { dateQueryParam, withoutEmptyValues } from "../../utils/query-params";
import { ExpenseCategory, PaymentMode, RecurrenceInterval } from "@prisma/client";
import { RECEIPT_URL_PATTERN } from "./receipt-path.util";

export const expenseCategoryEnum = z.nativeEnum(ExpenseCategory);
export const paymentModeEnum = z.nativeEnum(PaymentMode);
export const recurrenceIntervalEnum = z.nativeEnum(RecurrenceInterval);

export const expenseSplitSchema = z.object({
  participantName: z.string().min(1).max(120),
  amount: z.coerce.number().positive("Split amount must be greater than 0").max(MAX_MONEY, MONEY_TOO_LARGE),
});

export const createExpenseSchema = z
  .object({
    date: z.coerce.date().refine((date) => date <= new Date(), "Expense date cannot be in the future"),
    category: expenseCategoryEnum,
    amount: z.coerce.number().positive("Amount must be greater than 0").max(MAX_MONEY, MONEY_TOO_LARGE),
    paymentMode: paymentModeEnum,
    description: z.string().max(500).optional(),
    bankAccountId: z.string().uuid().optional(),
    isRecurring: looseBoolean().optional().default(false),
    recurrenceInterval: recurrenceIntervalEnum.optional(),
    recurrenceEndDate: z.coerce.date().optional(),
    splits: z.array(expenseSplitSchema).max(20).optional(),
    familyMemberId: z.string().uuid().nullable().optional(),
    receiptUrl: z.string().max(500).regex(RECEIPT_URL_PATTERN, "Invalid receipt URL").optional(),
    // When a same-day/amount/category expense already exists, create() rejects with 409 unless this is set —
    // the frontend re-submits with force:true after the user confirms "add anyway".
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
    if (data.splits?.length && data.splits.reduce((sum, s) => sum + s.amount, 0) > data.amount + 0.01) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Sum of split amounts cannot exceed the expense amount",
        path: ["splits"],
      });
    }
  });

export const updateExpenseSchema = z.object({
  date: z.coerce.date().refine((date) => date <= new Date(), "Expense date cannot be in the future").optional(),
  category: expenseCategoryEnum.optional(),
  amount: z.coerce.number().positive("Amount must be greater than 0").max(MAX_MONEY, MONEY_TOO_LARGE).optional(),
  paymentMode: paymentModeEnum.optional(),
  description: z.string().max(500).optional(),
  bankAccountId: z.string().uuid().optional(),
  isRecurring: looseBoolean().optional(),
  recurrenceInterval: recurrenceIntervalEnum.optional(),
  recurrenceEndDate: z.coerce.date().optional(),
  splits: z.array(expenseSplitSchema).max(20).optional(),
  familyMemberId: z.string().uuid().nullable().optional(),
  receiptUrl: z.string().max(500).regex(RECEIPT_URL_PATTERN, "Invalid receipt URL").optional(),
});

export const expenseListQuerySchema = withoutEmptyValues(
  z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortDir: z.enum(["asc", "desc"]).optional(),
    category: expenseCategoryEnum.optional(),
    from: dateQueryParam.optional(),
    to: dateQueryParam.optional(),
    familyMemberId: z.string().uuid().optional(),
  }),
);

export const spendingTrendsQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(24).optional(),
});

export const updateExpenseSplitSchema = z.object({
  isSettled: z.boolean(),
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
