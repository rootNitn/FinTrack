import { describe, expect, it } from "@jest/globals";
import { createMoneyRecordSchema, createRepaymentSchema } from "./money-tracker.dto";

describe("money tracker validation", () => {
  const record = { personName: " Alex ", direction: "LENT", amount: 100, date: "2026-11-01" };

  it("accepts lending and borrowing and trims names", () => {
    expect(createMoneyRecordSchema.parse(record).personName).toBe("Alex");
    expect(createMoneyRecordSchema.parse({ ...record, direction: "BORROWED" }).direction).toBe("BORROWED");
  });

  it.each([0, -10, 0.001, Infinity, 1000000000000])("rejects invalid amount %s", (amount) => {
    expect(createMoneyRecordSchema.safeParse({ ...record, amount }).success).toBe(false);
    expect(createRepaymentSchema.safeParse({ amount, date: record.date }).success).toBe(false);
  });

  it("rejects blank names, invalid dates and a due date before lending", () => {
    expect(createMoneyRecordSchema.safeParse({ ...record, personName: " " }).success).toBe(false);
    expect(createMoneyRecordSchema.safeParse({ ...record, date: "invalid" }).success).toBe(false);
    expect(createMoneyRecordSchema.safeParse({ ...record, dueDate: "2026-10-01" }).success).toBe(false);
  });
});