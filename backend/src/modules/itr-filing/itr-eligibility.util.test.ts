import { determineItrForm, ItrEligibilityInput } from "./itr-eligibility.util";
import { DEFAULT_ITR_DECLARATIONS } from "./itr-filing.types";

const noGains = { equityStcg: 0, equityLtcg: 0, debtStcg: 0, debtLtcg: 0, propertyGain: 0, goldGain: 0, cryptoIncome: 0 };

function input(overrides: Partial<ItrEligibilityInput> = {}): ItrEligibilityInput {
  return {
    residentialStatus: "RESIDENT",
    totalIncome: 1_200_000,
    regularBusinessIncome: 0,
    presumptiveIncome: 0,
    agricultureIncome: 0,
    capitalGains: noGains,
    declarations: DEFAULT_ITR_DECLARATIONS,
    ...overrides,
  };
}

describe("determineItrForm", () => {
  it("recommends ITR-1 for a resident salaried taxpayer with no complications", () => {
    const result = determineItrForm(input());
    expect(result.form).toBe("ITR-1");
    expect(result.checks.every((c) => c.passed)).toBe(true);
  });

  it("allows equity LTCG up to ₹1.25 lakh in ITR-1 but not above it", () => {
    expect(determineItrForm(input({ capitalGains: { ...noGains, equityLtcg: 125000 } })).form).toBe("ITR-1");

    const above = determineItrForm(input({ capitalGains: { ...noGains, equityLtcg: 125001 } }));
    expect(above.form).toBe("ITR-2");
    expect(above.checks.find((c) => c.code === "LTCG_112A_LIMIT")?.passed).toBe(false);
  });

  it.each([
    ["short-term equity gains", { equityStcg: 1 }],
    ["property gains", { propertyGain: 1 }],
    ["debt fund gains", { debtLtcg: 1 }],
    ["crypto income", { cryptoIncome: 1 }],
  ])("requires ITR-2 for %s", (_label, gains) => {
    expect(determineItrForm(input({ capitalGains: { ...noGains, ...gains } })).form).toBe("ITR-2");
  });

  it("requires ITR-2 for income above ₹50 lakh, non-residents and large agricultural income", () => {
    expect(determineItrForm(input({ totalIncome: 5_000_000 })).form).toBe("ITR-1");
    expect(determineItrForm(input({ totalIncome: 5_000_001 })).form).toBe("ITR-2");
    expect(determineItrForm(input({ residentialStatus: "NON_RESIDENT" })).form).toBe("ITR-2");
    expect(determineItrForm(input({ residentialStatus: "RNOR" })).form).toBe("ITR-2");
    expect(determineItrForm(input({ agricultureIncome: 5001 })).form).toBe("ITR-2");
  });

  it.each([
    "multipleHouseProperties",
    "foreignAssetsOrIncome",
    "companyDirector",
    "unlistedEquityShares",
    "broughtForwardLosses",
  ] as const)("requires ITR-2 when the %s declaration is set", (key) => {
    const result = determineItrForm(input({ declarations: { ...DEFAULT_ITR_DECLARATIONS, [key]: true } }));
    expect(result.form).toBe("ITR-2");
    expect(result.reasons).toHaveLength(1);
  });

  it("lists every failing condition as a reason", () => {
    const result = determineItrForm(
      input({ residentialStatus: "NON_RESIDENT", capitalGains: { ...noGains, propertyGain: 500000 } })
    );
    expect(result.reasons).toHaveLength(2);
  });

  it("recommends ITR-4 for presumptive business income when every simplified-form condition holds", () => {
    const result = determineItrForm(input({ presumptiveIncome: 600000 }));
    expect(result.form).toBe("ITR-4");
    expect(result.reasons[0]).toContain("44AD");
  });

  it("keeps ITR-4 available with equity LTCG up to ₹1.25 lakh", () => {
    expect(determineItrForm(input({ presumptiveIncome: 600000, capitalGains: { ...noGains, equityLtcg: 100000 } })).form).toBe("ITR-4");
  });

  it("requires ITR-3 for business profit computed from books", () => {
    const result = determineItrForm(input({ regularBusinessIncome: 300000 }));
    expect(result.form).toBe("ITR-3");
    expect(result.reasons[0]).toContain("books of account");
  });

  it("requires ITR-3 when presumptive income comes with something ITR-4 cannot handle", () => {
    const result = determineItrForm(input({ presumptiveIncome: 600000, capitalGains: { ...noGains, propertyGain: 800000 } }));
    expect(result.form).toBe("ITR-3");
    expect(result.reasons).toHaveLength(1);
    expect(determineItrForm(input({ presumptiveIncome: 600000, residentialStatus: "NON_RESIDENT" })).form).toBe("ITR-3");
    expect(determineItrForm(input({ presumptiveIncome: 600000, declarations: { ...DEFAULT_ITR_DECLARATIONS, companyDirector: true } })).form).toBe("ITR-3");
  });
});
