import { z } from "zod";
import { TransactionType } from "@prisma/client";
import { dateQueryParam, withoutEmptyValues } from "../../utils/query-params";

export const transactionTypeEnum = z.nativeEnum(TransactionType);

export const recentTransactionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const transactionListQuerySchema = withoutEmptyValues(
  z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortDir: z.enum(["asc", "desc"]).optional(),
    type: transactionTypeEnum.optional(),
    from: dateQueryParam.optional(),
    to: dateQueryParam.optional(),
    bankAccountId: z.string().uuid().optional(),
    category: z.string().optional(),
    familyMemberId: z.string().uuid().optional(),
  }),
);
