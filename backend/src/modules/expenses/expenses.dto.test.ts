import { createExpenseSchema, expenseListQuerySchema } from "./expenses.dto";

const validExpense = { date: "2026-01-05", category: "FOOD", amount: 250, paymentMode: "UPI" };

describe("createExpenseSchema", () => {
  it("rejects amounts the Decimal(14,2) column cannot store instead of failing with a 500", () => {
    expect(createExpenseSchema.safeParse({ ...validExpense, amount: 1e15 }).success).toBe(false);
    expect(createExpenseSchema.safeParse({ ...validExpense, amount: 999_999_999_999.99 }).success).toBe(true);
  });

  it("parses isRecurring 'false' as false", () => {
    const parsed = createExpenseSchema.parse({ ...validExpense, isRecurring: "false" });
    expect(parsed.isRecurring).toBe(false);
  });
});

describe("expenseListQuerySchema", () => {
  it("rejects values that would otherwise reach Prisma and 500", () => {
    expect(expenseListQuerySchema.safeParse({ from: "garbage" }).success).toBe(false);
    expect(expenseListQuerySchema.safeParse({ category: "NOT_A_CATEGORY" }).success).toBe(false);
    expect(expenseListQuerySchema.safeParse({ familyMemberId: "not-a-uuid" }).success).toBe(false);
  });

  it("accepts a normal filtered request and ignores empty params", () => {
    const parsed = expenseListQuerySchema.parse({ from: "2026-01-01", to: "2026-01-31", search: "", page: "2" });
    expect(parsed).toEqual({ from: "2026-01-01", to: "2026-01-31", page: "2" });
  });
});
