import { z } from "zod";

const money = z.number().finite().positive().max(999999999999.99).multipleOf(0.01);
const date = z.coerce.date();

export const createMoneyRecordSchema = z.object({
  personName: z.string().trim().min(1).max(150),
  direction: z.enum(["LENT", "BORROWED"]),
  amount: money,
  date,
  dueDate: date.nullable().optional(),
  notes: z.string().trim().max(2000).optional(),
}).refine((value) => !value.dueDate || value.dueDate >= value.date, {
  message: "Due date cannot be before the transaction date", path: ["dueDate"],
});

export const createRepaymentSchema = z.object({
  amount: money,
  date,
  notes: z.string().trim().max(2000).optional(),
});

export type CreateMoneyRecordInput = z.infer<typeof createMoneyRecordSchema>;
export type CreateRepaymentInput = z.infer<typeof createRepaymentSchema>;