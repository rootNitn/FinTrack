import { ZodTypeAny } from "zod";
import { MAX_MONEY, MAX_QUANTITY, maxDecimal } from "../utils/zod-helpers";
import { createSalesInvoiceSchema, createReceivablePaymentSchema } from "./business/sales.dto";
import { createLiabilitySchema } from "./liabilities/liabilities.dto";
import { salaryDetailsSchema } from "./tax/tax.dto";
import { capitalGainsTransactionInputSchema } from "./capital-gains/capital-gains.dto";
import { createFdPortfolioSchema } from "./fd/fd-portfolio.dto";
import { createBodyMetricSchema } from "./health/body-metrics.dto";
import { createHealthGoalSchema } from "./health/health-goals.dto";
import { createHealthReportResultSchema } from "./health/health-reports.dto";
import { createVitalSchema } from "./health/vitals.dto";
import { createStatementSchema } from "./credit-cards/credit-cards.dto";

const uuid = "123e4567-e89b-42d3-a456-426614174000";
const TOO_BIG = 1e15;

// Each case is a valid payload plus one field that exceeds the database column, which used to surface as an HTTP 500.
const cases: Array<[string, ZodTypeAny, Record<string, unknown>, Record<string, unknown>]> = [
  ["business invoice line quantity (Decimal 14,3)", createSalesInvoiceSchema, {
    businessId: uuid, customerId: uuid, invoiceNumber: "INV-1", warehouseId: uuid, dueDate: "2026-02-01",
    lines: [{ productId: uuid, quantity: 1, unitPrice: 10 }],
  }, { lines: [{ productId: uuid, quantity: MAX_QUANTITY * 10, unitPrice: 10 }] }],
  ["business invoice line unit price", createSalesInvoiceSchema, {
    businessId: uuid, customerId: uuid, invoiceNumber: "INV-1", warehouseId: uuid, dueDate: "2026-02-01",
    lines: [{ productId: uuid, quantity: 1, unitPrice: 10 }],
  }, { lines: [{ productId: uuid, quantity: 1, unitPrice: TOO_BIG }] }],
  ["business receivable payment", createReceivablePaymentSchema, { amount: 100 }, { amount: TOO_BIG }],
  ["liability amount", createLiabilitySchema, { name: "Loan", amount: 100 }, { amount: TOO_BIG }],
  ["liability EMI (nullable field)", createLiabilitySchema, { name: "Loan", amount: 100, emiAmount: 10 }, { emiAmount: TOO_BIG }],
  ["tax salary component", salaryDetailsSchema, { basicSalary: 1_000_000 }, { basicSalary: TOO_BIG }],
  ["capital gains quantity (Decimal 14,4)", capitalGainsTransactionInputSchema, {
    assetType: "STOCK", purchaseDate: "2024-01-01", purchasePrice: 10, saleDate: "2025-06-01", salePrice: 20, quantity: 5,
  }, { quantity: maxDecimal(14, 4) * 10 }],
  ["fixed deposit amount", createFdPortfolioSchema, {
    bankName: "Bank", amount: 100000, interestRate: 7, openingDate: "2026-01-01", maturityDate: "2027-01-01",
  }, { amount: TOO_BIG }],
  ["credit card statement reward points", createStatementSchema, {
    month: 1, year: 2026, statementDate: "2026-01-01", dueDate: "2026-01-20", totalDue: 100, minimumDue: 10,
  }, { rewardPointsEarned: TOO_BIG }],
  ["body weight", createBodyMetricSchema, { weightKg: 70 }, { weightKg: 100_000 }],
  ["vital value (Decimal 8,2)", createVitalSchema, { type: "BLOOD_SUGAR", value: 100 }, { value: 1e9 }],
  ["health goal target (Decimal 10,2)", createHealthGoalSchema, { type: "WEIGHT_TARGET", targetValue: 65 }, { targetValue: 1e12 }],
  ["lab result value (Decimal 12,4)", createHealthReportResultSchema, { testName: "Hb", value: 13 }, { value: 1e12 }],
];

describe("DTOs reject values larger than their database column instead of failing with a 500", () => {
  it.each(cases)("%s", (_name, schema, valid, overflow) => {
    expect(schema.safeParse(valid).success).toBe(true);
    expect(schema.safeParse({ ...valid, ...overflow }).success).toBe(false);
  });

  it("still accepts the largest storable money value", () => {
    expect(salaryDetailsSchema.safeParse({ basicSalary: MAX_MONEY }).success).toBe(true);
  });
});
