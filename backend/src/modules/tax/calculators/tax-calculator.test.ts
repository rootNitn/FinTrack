import { TaxAgeCategory, TaxRegimeType } from "@prisma/client";
import { TaxCalculator } from "./tax-calculator";
import { RegimeRuleSet, SlabRule, TaxCalculationInput } from "./tax-calculator.types";

function slabs(rows: Array<[number, number | null, number]>): SlabRule[] {
  return rows.map(([minIncome, maxIncome, ratePercent], i) => ({ slabOrder: i + 1, minIncome, maxIncome, ratePercent }));
}

const newRegime: RegimeRuleSet = {
  regime: "NEW" as TaxRegimeType,
  slabsByAge: Object.fromEntries(
    (["GENERAL", "SENIOR", "SUPER_SENIOR"] as TaxAgeCategory[]).map((age) => [
      age,
      slabs([[0, 400000, 0], [400000, 800000, 5], [800000, 1200000, 10], [1200000, 1600000, 15], [1600000, 2000000, 20], [2000000, 2400000, 25], [2400000, null, 30]]),
    ])
  ) as RegimeRuleSet["slabsByAge"],
  rebate: { thresholdIncome: 1200000, maxRebateAmount: 60000, marginalReliefEnabled: true },
  surcharge: [],
  cess: [{ label: "Cess", ratePercent: 4 }],
  deductions: { STANDARD_DEDUCTION: { code: "STANDARD_DEDUCTION", label: "Standard Deduction", maxLimit: 75000, ratePercent: null, isAllowed: true } },
};

function input(overrides: Partial<TaxCalculationInput["capitalGains"]> = {}): TaxCalculationInput {
  return {
    financialYearCode: "2025-26",
    personal: { age: 34, gender: "MALE", residentialStatus: "RESIDENT", employmentType: "SALARIED", state: "Karnataka" },
    salary: {
      basicSalary: 1275000, hraReceived: 0, rentPaid: 0, specialAllowance: 0, bonus: 0, commission: 0, employerPf: 0,
      employeePf: 0, gratuity: 0, leaveEncashment: 0, otherAllowances: 0, perquisites: 0, professionalTax: 0,
    },
    houseProperty: { type: "NONE", rentalIncome: 0, municipalTaxes: 0, homeLoanInterest: 0 },
    otherIncome: { savingsInterest: 0, fdInterest: 0, rdInterest: 0, dividendIncome: 0, familyPension: 0, agricultureIncome: 0, otherSourcesIncome: 0 },
    businessIncome: { businessProfit: 0, professionalIncome: 0, presumptiveIncome: 0 },
    capitalGains: { equityStcg: 0, equityLtcg: 0, debtStcg: 0, debtLtcg: 0, propertyGain: 0, goldGain: 0, cryptoIncome: 0, ...overrides },
    deductions: {
      section80C: 0, section80CCD1B: 0, section80DSelf: 0, isSelfOrFamilySenior: false, section80DParents: 0,
      isParentsSenior: false, section80E: 0, section80G: 0, employerNpsContribution: 0, otherDeductions: 0,
    },
  };
}

describe("Sec 87A rebate and capital gains", () => {
  it("gives the full rebate when total income (₹12L after standard deduction) is within the limit", () => {
    const result = TaxCalculator.calculate("NEW", input(), newRegime);
    expect(result.taxableIncome).toBe(1_200_000);
    expect(result.rebateAmount).toBe(60_000);
    expect(result.totalTaxPayable).toBe(0);
  });

  it("denies the rebate when special-rate capital gains push total income over the limit", () => {
    // Normal income is still ₹12L, but total income is ₹15L (₹12L + ₹3L short-term gains), so the
    // ₹60,000 rebate must not apply: ₹60,000 slab tax + ₹60,000 (20% of 3L) = ₹1,20,000 + 4% cess.
    const result = TaxCalculator.calculate("NEW", input({ equityStcg: 300000 }), newRegime);
    expect(result.rebateAmount).toBe(0);
    expect(result.totalTaxPayable).toBe(124_800);
  });

  it("counts long-term and crypto gains toward the limit as well", () => {
    expect(TaxCalculator.calculate("NEW", input({ equityLtcg: 200000 }), newRegime).rebateAmount).toBe(0);
    expect(TaxCalculator.calculate("NEW", input({ cryptoIncome: 150000 }), newRegime).rebateAmount).toBe(0);
  });

  it("still applies marginal relief when total income is only slightly over the limit", () => {
    // ₹50,000 over the ₹12L limit: tax on normal income (₹60,000) minus the excess leaves ₹10,000 relief.
    expect(TaxCalculator.calculate("NEW", input({ cryptoIncome: 50000 }), newRegime).rebateAmount).toBe(10_000);
  });
});
