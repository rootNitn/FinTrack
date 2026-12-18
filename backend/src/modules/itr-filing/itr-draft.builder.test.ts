import { TaxAgeCategory, TaxRegimeType } from "@prisma/client";
import { TaxCalculator } from "../tax/calculators/tax-calculator";
import { DeductionRule, RegimeRuleSet, SlabRule, TaxCalculationInput, TaxComparisonResult } from "../tax/calculators/tax-calculator.types";
import { buildItrDraft, dedupeForm16ByTan, ItrDraftSource } from "./itr-draft.builder";
import { DEFAULT_ITR_DECLARATIONS, ItrDraft } from "./itr-filing.types";

function slabs(rows: Array<[number, number | null, number]>): SlabRule[] {
  return rows.map(([minIncome, maxIncome, ratePercent], i) => ({ slabOrder: i + 1, minIncome, maxIncome, ratePercent }));
}

function deduction(code: string, label: string, maxLimit: number | null, isAllowed: boolean, ratePercent: number | null = null): DeductionRule {
  return { code, label, maxLimit, ratePercent, isAllowed };
}

function ruleSet(regime: TaxRegimeType): RegimeRuleSet {
  const isOld = regime === "OLD";
  const table = isOld
    ? slabs([[0, 250000, 0], [250000, 500000, 5], [500000, 1000000, 20], [1000000, null, 30]])
    : slabs([[0, 400000, 0], [400000, 800000, 5], [800000, 1200000, 10], [1200000, 1600000, 15], [1600000, 2000000, 20], [2000000, 2400000, 25], [2400000, null, 30]]);
  const deductions = [
    deduction("STANDARD_DEDUCTION", "Standard Deduction", isOld ? 50000 : 75000, true),
    deduction("SEC_80C", "Section 80C", 150000, isOld),
    deduction("SEC_80CCD_1B", "Section 80CCD(1B)", 50000, isOld),
    deduction("SEC_80D_SELF_NON_SENIOR", "Section 80D - Self", 25000, isOld),
    deduction("SEC_80D_PARENTS_NON_SENIOR", "Section 80D - Parents", 25000, isOld),
    deduction("SEC_80E", "Section 80E", null, isOld),
    deduction("SEC_80G", "Section 80G", null, isOld),
    deduction("SEC_80TTA", "Section 80TTA", 10000, isOld),
    deduction("SEC_80TTB", "Section 80TTB", 50000, isOld),
    deduction("SEC_80CCD_2", "Section 80CCD(2)", null, true, 14),
    deduction("OTHER_DEDUCTIONS", "Other deductions", null, isOld),
  ];
  const bands: Record<TaxAgeCategory, SlabRule[]> = { GENERAL: table, SENIOR: table, SUPER_SENIOR: table };
  return {
    regime,
    slabsByAge: bands,
    rebate: isOld
      ? { thresholdIncome: 500000, maxRebateAmount: 12500, marginalReliefEnabled: true }
      : { thresholdIncome: 1200000, maxRebateAmount: 60000, marginalReliefEnabled: true },
    surcharge: [{ slabOrder: 1, minIncome: 5000000, maxIncome: null, ratePercent: 10, marginalReliefEnabled: true }],
    cess: [{ label: "Cess", ratePercent: 4 }],
    deductions: Object.fromEntries(deductions.map((d) => [d.code, d])),
  };
}

function baseInputs(): TaxCalculationInput {
  return {
    financialYearCode: "2025-26",
    personal: { age: 34, gender: "MALE", residentialStatus: "RESIDENT", employmentType: "SALARIED", state: "Karnataka" },
    salary: {
      basicSalary: 1000000, hraReceived: 200000, rentPaid: 240000, specialAllowance: 100000, bonus: 0, commission: 0,
      employerPf: 0, employeePf: 0, gratuity: 0, leaveEncashment: 0, otherAllowances: 0, perquisites: 0, professionalTax: 2400,
    },
    houseProperty: { type: "NONE", rentalIncome: 0, municipalTaxes: 0, homeLoanInterest: 0 },
    otherIncome: { savingsInterest: 8000, fdInterest: 20000, rdInterest: 0, dividendIncome: 5000, familyPension: 0, agricultureIncome: 0, otherSourcesIncome: 0 },
    businessIncome: { businessProfit: 0, professionalIncome: 0, presumptiveIncome: 0 },
    capitalGains: { equityStcg: 0, equityLtcg: 0, debtStcg: 0, debtLtcg: 0, propertyGain: 0, goldGain: 0, cryptoIncome: 0 },
    deductions: {
      section80C: 150000, section80CCD1B: 0, section80DSelf: 25000, isSelfOrFamilySenior: false, section80DParents: 0,
      isParentsSenior: false, section80E: 0, section80G: 0, employerNpsContribution: 0, otherDeductions: 0,
    },
  };
}

function makeSource(
  overrides: Partial<ItrDraftSource> = {},
  inputChanges: (inputs: TaxCalculationInput) => void = () => undefined
): ItrDraftSource {
  const inputs = baseInputs();
  inputChanges(inputs);
  const old = TaxCalculator.calculate("OLD", inputs, ruleSet("OLD"));
  const newRegime = TaxCalculator.calculate("NEW", inputs, ruleSet("NEW"));
  const result: TaxComparisonResult = {
    financialYearCode: "2025-26",
    old,
    new: newRegime,
    recommendedRegime: old.totalTaxPayable <= newRegime.totalTaxPayable ? "OLD" : "NEW",
    taxSaved: Math.abs(old.totalTaxPayable - newRegime.totalTaxPayable),
    suggestions: [],
  };
  return {
    financialYearCode: "2025-26",
    assessmentYear: "2026-27",
    regime: "OLD",
    inputs,
    result,
    calculationSavedAt: new Date("2026-05-10T00:00:00Z"),
    declarations: DEFAULT_ITR_DECLARATIONS,
    taxpayer: { name: "Asha Rao", dateOfBirth: null, pan: "ABCDE1234F" },
    form16: [],
    form26as: null,
    ais: null,
    capitalGainsTransactions: [],
    reconciliationWarnings: [],
    now: new Date("2026-06-15T00:00:00Z"),
    ...overrides,
  };
}

function value(draft: ItrDraft, sectionCode: string, labelStart: string): number | string | undefined {
  return draft.sections.find((s) => s.code === sectionCode)?.fields.find((f) => f.label.startsWith(labelStart))?.value;
}

const form16 = (tan: string | null, tds: number, createdAt: string, gross = 1_300_000) => ({
  employerName: "Acme Ltd",
  tan,
  grossSalary: gross,
  tdsDeducted: tds,
  createdAt: new Date(createdAt),
});

describe("buildItrDraft", () => {
  it("builds an ITR-1 pack whose income and tax figures agree with the tax engine", () => {
    const source = makeSource({ form16: [form16("BLRA12345B", 90000, "2026-05-01")] });
    const draft = buildItrDraft(source);
    const old = source.result.old;

    expect(draft.recommendation.form).toBe("ITR-1");
    expect(draft.regime).toBe("OLD");
    expect(value(draft, "SCHEDULE_S", "Income chargeable under the head Salaries")).toBe(old.incomeBreakdown.salaryIncome - 50000);
    expect(value(draft, "SCHEDULE_S", "Standard deduction")).toBe(50000);
    expect(value(draft, "SCHEDULE_VIA", "Total deductions")).toBe(old.totalDeductions - 50000);
    expect(value(draft, "PART_B_TI", "Total income taxed at slab rates")).toBe(old.taxableIncome);
    expect(value(draft, "PART_B_TTI", "Total tax liability")).toBe(old.totalTaxPayable);
    expect(draft.summary.totalTaxLiability).toBe(old.totalTaxPayable);
    // Heads must add up to the engine's taxable income — otherwise the stale-calculation warning fires.
    expect(draft.checklist.find((c) => c.id === "heads-vs-calculation")).toBeUndefined();
  });

  it("nets taxes paid against the liability and rounds the balance to ₹10", () => {
    const source = makeSource({
      form16: [form16("BLRA12345B", 90000, "2026-05-01")],
      form26as: { employerTds: 90000, bankTds: 2003, dividendTds: 0, propertyTds: 0, professionalIncomeTds: 0, advanceTax: 10000, selfAssessmentTax: 0 },
      ais: { interestIncome: 28000, dividendIncome: 5000, tcsAmount: 501, advanceTax: 0 },
    });
    const draft = buildItrDraft(source);
    const paid = 90000 + 2003 + 501 + 10000;

    expect(draft.summary.taxesPaid).toBe(paid);
    expect(draft.summary.netPayable).toBe(Math.round((source.result.old.totalTaxPayable - paid) / 10) * 10);
    expect(value(draft, "SCHEDULE_IT", "Advance tax paid")).toBe(10000);
  });

  it("counts TDS once per employer TAN when a Form 16 was imported twice", () => {
    const records = [
      form16("BLRA12345B", 80000, "2026-05-01"),
      form16("BLRA12345B", 90000, "2026-05-20"),
      form16("MUMB98765C", 5000, "2026-05-02", 100000),
    ];
    expect(dedupeForm16ByTan(records).map((r) => r.tdsDeducted).sort((a, b) => a - b)).toEqual([5000, 90000]);

    const draft = buildItrDraft(makeSource({ form16: records }));
    expect(value(draft, "SCHEDULE_TDS", "TDS on salary")).toBe(95000);
  });

  it("falls back to Form 26AS employer TDS when no Form 16 is imported", () => {
    const draft = buildItrDraft(
      makeSource({ form26as: { employerTds: 70000, bankTds: 0, dividendTds: 0, propertyTds: 0, professionalIncomeTds: 0, advanceTax: 0, selfAssessmentTax: 0 } })
    );
    expect(value(draft, "SCHEDULE_TDS", "TDS on salary")).toBe(70000);
    expect(draft.checklist.find((c) => c.id === "form16")?.status).toBe("warning");
  });

  it("switches to ITR-2 with a capital-gains schedule and transaction detail", () => {
    const source = makeSource(
      {
        capitalGainsTransactions: [
          {
            assetType: "STOCK", termType: "LONG", purchaseDate: new Date("2023-01-10T00:00:00Z"), saleDate: new Date("2025-09-05T00:00:00Z"),
            purchasePrice: 100000, salePrice: 380000, expenses: 500, gainAmount: 279500,
          },
        ],
      },
      (inputs) => {
        inputs.capitalGains.equityLtcg = 279500;
      }
    );
    const draft = buildItrDraft(source);
    const cg = draft.sections.find((s) => s.code === "SCHEDULE_CG");

    expect(draft.recommendation.form).toBe("ITR-2");
    expect(draft.recommendation.reasons.join(" ")).toContain("112A");
    expect(value(draft, "SCHEDULE_CG", "Long-term gain — equity")).toBe(279500);
    expect(cg?.fields.find((f) => f.label.startsWith("Long-term gain — equity"))?.note).toContain("₹1,54,500");
    expect(cg?.table?.rows[0][2]).toBe("10/01/2023");
    expect(cg?.table?.rows[0][8]).toBe("Sec 112A (equity, STT paid)");
    expect(value(draft, "PART_B_TI", "Long-term capital gains — Sec 112A")).toBe(279500);
    expect(draft.checklist.find((c) => c.id === "capital-gains-vs-transactions")).toBeUndefined();
  });

  it("flags capital gains that disagree with the recorded transactions", () => {
    const draft = buildItrDraft(
      makeSource({
        capitalGainsTransactions: [
          {
            assetType: "PROPERTY", termType: "LONG", purchaseDate: new Date("2015-01-01T00:00:00Z"), saleDate: new Date("2025-08-01T00:00:00Z"),
            purchasePrice: 2000000, salePrice: 5000000, expenses: 0, gainAmount: 3000000,
          },
        ],
      })
    );
    expect(draft.checklist.find((c) => c.id === "capital-gains-vs-transactions")?.status).toBe("warning");
  });

  it("applies new-regime rules: no Chapter VI-A deductions and the higher standard deduction", () => {
    const draft = buildItrDraft(makeSource({ regime: "NEW" }));
    expect(draft.regime).toBe("NEW");
    expect(value(draft, "SCHEDULE_S", "Standard deduction")).toBe(75000);
    expect(value(draft, "SCHEDULE_VIA", "Total deductions")).toBe(0);
    expect(value(draft, "SCHEDULE_VIA", "Total deductions")).not.toBeUndefined();
    expect(value(draft, "GENERAL", "Tax regime")).toContain("New regime");
  });

  it("explains that self-occupied loan interest is not deductible under the new regime", () => {
    const draft = buildItrDraft(
      makeSource({ regime: "NEW" }, (inputs) => {
        inputs.houseProperty = { type: "SELF_OCCUPIED", rentalIncome: 0, municipalTaxes: 0, homeLoanInterest: 150000 };
      })
    );
    const interest = draft.sections.find((s) => s.code === "SCHEDULE_HP")?.fields.find((f) => f.label.startsWith("Interest on borrowed capital"));
    expect(interest?.value).toBe(0);
    expect(interest?.note).toContain("new regime");
  });

  it("warns when AIS shows more interest or dividend than the calculation", () => {
    const draft = buildItrDraft(makeSource({ ais: { interestIncome: 60000, dividendIncome: 30000, tcsAmount: 0, advanceTax: 0 } }));
    expect(draft.checklist.find((c) => c.id === "interest-vs-ais")?.status).toBe("warning");
    expect(draft.checklist.find((c) => c.id === "dividend-vs-ais")?.status).toBe("warning");
  });

  it("surfaces reconciliation warnings and a pay-before-filing action when tax is due", () => {
    const draft = buildItrDraft(makeSource({ reconciliationWarnings: ["AIS Salary Income does not match."] }));
    expect(draft.checklist.some((c) => c.id.startsWith("reconciliation") && c.detail.includes("AIS Salary"))).toBe(true);
    expect(draft.summary.netPayable).toBeGreaterThan(0);
    expect(draft.checklist.find((c) => c.id === "tax-payable")?.status).toBe("action");
  });

  it("reports a refund when taxes paid exceed the liability", () => {
    const draft = buildItrDraft(
      makeSource({ form26as: { employerTds: 900000, bankTds: 0, dividendTds: 0, propertyTds: 0, professionalIncomeTds: 0, advanceTax: 0, selfAssessmentTax: 0 } })
    );
    expect(draft.summary.netPayable).toBeLessThan(0);
    expect(draft.checklist.find((c) => c.id === "refund")).toBeDefined();
    expect(value(draft, "PART_B_TTI", "Refund due")).toBe(Math.abs(draft.summary.netPayable));
  });

  it("builds an ITR-4 pack with a presumptive-income schedule and turnover reminder", () => {
    const draft = buildItrDraft(
      makeSource({}, (inputs) => {
        inputs.businessIncome.presumptiveIncome = 600000;
      })
    );
    expect(draft.recommendation.form).toBe("ITR-4");
    expect(value(draft, "SCHEDULE_BP", "Presumptive income declared")).toBe(600000);
    expect(value(draft, "SCHEDULE_BP", "Gross turnover")).toBe("Enter from your records");
    expect(value(draft, "PART_B_TI", "Profits and gains of business or profession")).toBe(600000);
    expect(draft.checklist.find((c) => c.id === "presumptive-limits")?.status).toBe("action");
    // Heads, including business income, still add up to the engine's taxable income.
    expect(draft.checklist.find((c) => c.id === "heads-vs-calculation")).toBeUndefined();
    expect(draft.steps[1]).toContain("ITR-4 (Sugam)");
  });

  it("builds an ITR-3 pack for business profit from books", () => {
    const draft = buildItrDraft(
      makeSource({}, (inputs) => {
        inputs.businessIncome.businessProfit = 400000;
        inputs.businessIncome.professionalIncome = 100000;
      })
    );
    expect(draft.recommendation.form).toBe("ITR-3");
    expect(value(draft, "SCHEDULE_BP", "Total income from business")).toBe(500000);
    expect(draft.checklist.find((c) => c.id === "books-of-account")?.status).toBe("action");
    expect(draft.checklist.find((c) => c.id === "heads-vs-calculation")).toBeUndefined();
  });

  it("uses the filing window to label the type of return", () => {
    const belated = buildItrDraft(makeSource({ now: new Date("2026-11-30T00:00:00Z") }));
    expect(value(belated, "GENERAL", "Type of return")).toContain("139(4)");
    expect(belated.deadlines?.window).toBe("BELATED");
  });
});
