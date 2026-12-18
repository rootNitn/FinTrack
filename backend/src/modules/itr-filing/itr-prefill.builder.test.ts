import { ageAtFinancialYearEnd, buildItrPrefill, ItrPrefillSource, PrefillSalarySlip } from "./itr-prefill.builder";

function slip(month: string, overrides: Partial<PrefillSalarySlip> = {}): PrefillSalarySlip {
  return {
    month, basicSalary: 50000, hra: 20000, specialAllowance: 25000, conveyance: 0, medicalAllowance: 0, lta: 0,
    bonus: 0, commission: 0, otherAllowances: 5000, employerPf: 6000, employeePf: 6000, professionalTax: 200, ...overrides,
  };
}

function source(overrides: Partial<ItrPrefillSource> = {}): ItrPrefillSource {
  return {
    financialYearCode: "2025-26",
    dateOfBirth: new Date("1990-08-15T00:00:00Z"),
    form16: [],
    salarySlips: [],
    ais: null,
    hasForm26as: false,
    capitalGains: [],
    ...overrides,
  };
}

const form16 = (tan: string | null, gross: number, createdAt: string) => ({
  tan, grossSalary: gross, professionalTax: 2400, employerNpsContribution: 0, deductions: 0, createdAt: new Date(createdAt),
});

describe("ageAtFinancialYearEnd", () => {
  it("counts age on 31 March at the end of the financial year", () => {
    expect(ageAtFinancialYearEnd(new Date("1990-08-15T00:00:00Z"), "2025-26")).toBe(35);
    expect(ageAtFinancialYearEnd(new Date("1990-02-15T00:00:00Z"), "2025-26")).toBe(36);
    expect(ageAtFinancialYearEnd(new Date("1966-03-31T00:00:00Z"), "2025-26")).toBe(60);
    expect(ageAtFinancialYearEnd(new Date("1966-04-01T00:00:00Z"), "2025-26")).toBe(59);
    expect(ageAtFinancialYearEnd(new Date("1990-01-01T00:00:00Z"), "bad")).toBeNull();
  });
});

describe("buildItrPrefill", () => {
  it("uses the Form 16 annual total and splits it using the salary slips", () => {
    const result = buildItrPrefill(source({ form16: [form16("BLRA12345B", 1_300_000, "2026-05-01")], salarySlips: [slip("April"), slip("May")] }));
    const s = result.inputs.salary;

    expect(s.basicSalary + s.hraReceived + s.specialAllowance + s.bonus + s.commission + s.otherAllowances).toBe(1_300_000);
    // Slip proportions: basic 50 : hra 20 : special 25 : other 5.
    expect(s.hraReceived).toBe(260_000);
    expect(s.specialAllowance).toBe(325_000);
    expect(s.professionalTax).toBe(2400); // Form 16 value wins over scaled slips
    expect(result.sources).toMatchObject({ form16: 1, salarySlips: 2, ais: false });
    expect(result.notes.join(" ")).toContain("from Form 16");
  });

  it("counts a Form 16 imported twice for the same employer only once", () => {
    const result = buildItrPrefill(
      source({ form16: [form16("BLRA12345B", 900_000, "2026-05-01"), form16("BLRA12345B", 1_200_000, "2026-05-20")] })
    );
    expect(result.inputs.salary.basicSalary).toBe(1_200_000);
    expect(result.sources.form16).toBe(1);
  });

  it("annualises salary slips when no annual document exists", () => {
    const result = buildItrPrefill(source({ salarySlips: [slip("April")] }));
    expect(result.inputs.salary.basicSalary).toBe(600_000); // 50,000 × 12
    expect(result.inputs.salary.professionalTax).toBe(2400);
    expect(result.notes.join(" ")).toContain("annualising 1 salary slip");
  });

  it("counts employee PF toward Section 80C", () => {
    const result = buildItrPrefill(source({ salarySlips: [slip("April")] }));
    expect(result.inputs.deductions.section80C).toBe(72_000);
  });

  it("uses the AIS salary as basic salary and AIS interest / dividend as income", () => {
    const result = buildItrPrefill(
      source({ ais: { salaryIncome: 900_000, interestIncome: 30_000, dividendIncome: 4_000, businessIncome: 0 } })
    );
    expect(result.inputs.salary.basicSalary).toBe(900_000);
    expect(result.inputs.otherIncome).toMatchObject({ fdInterest: 30_000, dividendIncome: 4_000 });
    expect(result.sources.ais).toBe(true);
  });

  it("treats AIS business receipts as a hint, not as profit", () => {
    const result = buildItrPrefill(source({ ais: { salaryIncome: 0, interestIncome: 0, dividendIncome: 0, businessIncome: 800_000 } }));
    expect(result.businessReceipts).toBe(800_000);
    expect(result.inputs.businessIncome).toEqual({ businessProfit: 0, professionalIncome: 0, presumptiveIncome: 0 });
    expect(result.inputs.personal.employmentType).toBe("BUSINESS");
  });

  it("buckets recorded capital gains and ignores net losses", () => {
    const result = buildItrPrefill(
      source({
        capitalGains: [
          { assetType: "STOCK", termType: "LONG", gainAmount: 200_000 },
          { assetType: "MUTUAL_FUND", termType: "LONG", gainAmount: 50_000 },
          { assetType: "STOCK", termType: "SHORT", gainAmount: -10_000 },
          { assetType: "PROPERTY", termType: "LONG", gainAmount: 1_000_000 },
          { assetType: "CRYPTO", termType: "SHORT", gainAmount: 25_000 },
        ],
      })
    );
    expect(result.inputs.capitalGains).toEqual({
      equityStcg: 0, equityLtcg: 250_000, debtStcg: 0, debtLtcg: 0, propertyGain: 1_000_000, goldGain: 0, cryptoIncome: 25_000,
    });
    expect(result.sources.capitalGainsTransactions).toBe(5);
  });

  it("derives age from the date of birth, or warns when it is missing", () => {
    expect(buildItrPrefill(source()).inputs.personal.age).toBe(35);
    const withoutDob = buildItrPrefill(source({ dateOfBirth: null }));
    expect(withoutDob.inputs.personal.age).toBe(30);
    expect(withoutDob.notes.join(" ")).toContain("date of birth");
  });

  it("returns zeroed inputs when nothing has been imported", () => {
    const result = buildItrPrefill(source());
    expect(result.inputs.salary.basicSalary).toBe(0);
    expect(result.sources).toEqual({ form16: 0, salarySlips: 0, ais: false, form26as: false, capitalGainsTransactions: 0 });
  });
});
