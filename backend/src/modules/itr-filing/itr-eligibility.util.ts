import { CapitalGainsInput, ResidentialStatus } from "../tax/calculators/tax-calculator.types";
import { ItrDeclarations, ItrEligibilityCheck, ItrFormRecommendation } from "./itr-filing.types";

/** Eligibility limits for the simplified forms (ITR-1 Sahaj / ITR-4 Sugam), AY 2025-26 onwards
 * (documented assumption — the legal criteria are not DB-driven in this app; update here when the
 * CBDT revises them). */
export const ITR1_TOTAL_INCOME_LIMIT = 5_000_000;
export const ITR1_AGRICULTURE_INCOME_LIMIT = 5_000;
/** LTCG u/s 112A may be reported in ITR-1 / ITR-4 only up to this amount (and no other capital gains). */
export const ITR1_LTCG_112A_LIMIT = 125_000;

export interface ItrEligibilityInput {
  residentialStatus: ResidentialStatus;
  /** Total income including special-rate capital gains / VDA income. */
  totalIncome: number;
  /** Business or professional profit computed from books of account (needs ITR-3). */
  regularBusinessIncome: number;
  /** Presumptive income u/s 44AD / 44ADA / 44AE (eligible for ITR-4). */
  presumptiveIncome: number;
  agricultureIncome: number;
  capitalGains: CapitalGainsInput;
  declarations: ItrDeclarations;
}

function inr(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

/** Picks the ITR form for an individual:
 * - ITR-1 / ITR-4: only when every "simplified form" condition holds (ITR-4 when the taxpayer has
 *   presumptive business income, ITR-1 otherwise);
 * - ITR-3: business/professional income that is not presumptive, or presumptive income combined
 *   with something ITR-4 cannot handle;
 * - ITR-2: everything else (no business income). */
export function determineItrForm(input: ItrEligibilityInput): ItrFormRecommendation {
  const { capitalGains: cg, declarations: d } = input;

  const otherCapitalGains =
    Math.max(0, cg.equityStcg) + Math.max(0, cg.debtStcg) + Math.max(0, cg.debtLtcg) + Math.max(0, cg.propertyGain) + Math.max(0, cg.goldGain);
  const ltcg112a = Math.max(0, cg.equityLtcg);

  const checks: ItrEligibilityCheck[] = [
    {
      code: "RESIDENT",
      label: "Resident (ordinarily resident) individual",
      passed: input.residentialStatus === "RESIDENT",
      detail: "Non-residents and Resident-but-Not-Ordinarily-Resident (RNOR) individuals cannot use the simplified forms (ITR-1 / ITR-4).",
    },
    {
      code: "TOTAL_INCOME_LIMIT",
      label: "Total income up to ₹50 lakh",
      passed: input.totalIncome <= ITR1_TOTAL_INCOME_LIMIT,
      detail: `Your total income is ${inr(input.totalIncome)}; the simplified forms are limited to ₹50,00,000.`,
    },
    {
      code: "CAPITAL_GAINS_OTHER",
      label: "No capital gains other than LTCG u/s 112A",
      passed: otherCapitalGains <= 0,
      detail: `Short-term gains, property, gold and debt-fund gains (${inr(otherCapitalGains)} in your data) need the full capital-gains schedules of ITR-2 / ITR-3.`,
    },
    {
      code: "LTCG_112A_LIMIT",
      label: "LTCG u/s 112A up to ₹1.25 lakh",
      passed: ltcg112a <= ITR1_LTCG_112A_LIMIT,
      detail: `Your equity LTCG is ${inr(ltcg112a)}; the simplified forms allow at most ₹1,25,000.`,
    },
    {
      code: "NO_VDA_INCOME",
      label: "No crypto / virtual digital asset income",
      passed: cg.cryptoIncome <= 0,
      detail: "Income from transfer of virtual digital assets is reported in Schedule VDA, available only in ITR-2 or ITR-3.",
    },
    {
      code: "AGRICULTURE_INCOME",
      label: "Agricultural income up to ₹5,000",
      passed: input.agricultureIncome <= ITR1_AGRICULTURE_INCOME_LIMIT,
      detail: `Your agricultural income is ${inr(input.agricultureIncome)}; the simplified forms allow at most ₹5,000.`,
    },
    {
      code: "SINGLE_HOUSE_PROPERTY",
      label: "Income from at most one house property",
      passed: !d.multipleHouseProperties,
      detail: "Owning more than one house property needs the schedules of ITR-2 / ITR-3.",
    },
    {
      code: "NO_FOREIGN_ASSETS",
      label: "No foreign assets or foreign income",
      passed: !d.foreignAssetsOrIncome,
      detail: "Foreign assets, foreign-source income or signing authority abroad need Schedule FA / FSI (ITR-2 / ITR-3).",
    },
    {
      code: "NOT_DIRECTOR",
      label: "Not a director of a company",
      passed: !d.companyDirector,
      detail: "Directors of companies must file ITR-2 or ITR-3.",
    },
    {
      code: "NO_UNLISTED_SHARES",
      label: "No investment in unlisted equity shares",
      passed: !d.unlistedEquityShares,
      detail: "Holding unlisted equity shares at any time in the year needs ITR-2 or ITR-3.",
    },
    {
      code: "NO_BROUGHT_FORWARD_LOSSES",
      label: "No losses to bring forward or carry forward",
      passed: !d.broughtForwardLosses,
      detail: "The simplified forms have no schedules for brought-forward / carried-forward losses.",
    },
  ];

  const failed = checks.filter((c) => !c.passed);
  const failedReasons = failed.map((c) => `${c.label} — ${c.detail}`);
  const hasBusinessIncome = input.regularBusinessIncome > 0 || input.presumptiveIncome > 0;

  if (hasBusinessIncome) {
    if (input.regularBusinessIncome <= 0 && failed.length === 0) {
      return {
        form: "ITR-4",
        title: "File ITR-4 (Sugam)",
        reasons: [
          `Your business or professional income (${inr(input.presumptiveIncome)}) is presumptive (Sec 44AD / 44ADA / 44AE) and every other condition fits the simplified ITR-4.`,
        ],
        checks,
      };
    }
    const reasons = [...failedReasons];
    if (input.regularBusinessIncome > 0) {
      reasons.unshift(
        `You have business or professional income of ${inr(input.regularBusinessIncome)} computed from books of account, which cannot be filed in ITR-4 (presumptive taxation only).`
      );
    }
    return { form: "ITR-3", title: "File ITR-3", reasons, checks };
  }

  if (failed.length === 0) {
    return {
      form: "ITR-1",
      title: "File ITR-1 (Sahaj)",
      reasons: ["Your income and declarations fit every ITR-1 condition, so the simpler ITR-1 form is enough."],
      checks,
    };
  }

  return { form: "ITR-2", title: "File ITR-2", reasons: failedReasons, checks };
}
