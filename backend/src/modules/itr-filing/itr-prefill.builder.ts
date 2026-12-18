import { TaxCalculationInput } from "../tax/calculators/tax-calculator.types";

export interface PrefillForm16 {
  tan: string | null;
  grossSalary: number;
  professionalTax: number;
  employerNpsContribution: number;
  /** Chapter VI-A deductions reported on Form 16 (an aggregate — no per-section split). */
  deductions: number;
  createdAt: Date;
}

export interface PrefillSalarySlip {
  month: string | null;
  basicSalary: number;
  hra: number;
  specialAllowance: number;
  conveyance: number;
  medicalAllowance: number;
  lta: number;
  bonus: number;
  commission: number;
  otherAllowances: number;
  employerPf: number;
  employeePf: number;
  professionalTax: number;
}

export interface PrefillAis {
  salaryIncome: number;
  interestIncome: number;
  dividendIncome: number;
  /** Business / professional *receipts* reported by deductors — not profit. */
  businessIncome: number;
}

export interface PrefillCapitalGain {
  assetType: string;
  termType: string;
  gainAmount: number;
}

export interface ItrPrefillSource {
  financialYearCode: string;
  dateOfBirth: Date | null;
  form16: PrefillForm16[];
  salarySlips: PrefillSalarySlip[];
  ais: PrefillAis | null;
  hasForm26as: boolean;
  capitalGains: PrefillCapitalGain[];
}

export interface ItrPrefill {
  inputs: TaxCalculationInput;
  sources: {
    form16: number;
    salarySlips: number;
    ais: boolean;
    form26as: boolean;
    capitalGainsTransactions: number;
  };
  /** Gross business / professional receipts seen in AIS — a hint for the turnover question. */
  businessReceipts: number;
  /** Plain-language explanations of how figures were derived and what the user should double-check. */
  notes: string[];
}

function inr(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function sum(values: number[]): number {
  return values.reduce((total, v) => total + v, 0);
}

export function emptyTaxInputs(financialYearCode: string): TaxCalculationInput {
  return {
    financialYearCode,
    personal: { age: 30, gender: "MALE", residentialStatus: "RESIDENT", employmentType: "SALARIED", state: "Maharashtra" },
    salary: {
      basicSalary: 0, hraReceived: 0, rentPaid: 0, specialAllowance: 0, bonus: 0, commission: 0, employerPf: 0,
      employeePf: 0, gratuity: 0, leaveEncashment: 0, otherAllowances: 0, perquisites: 0, professionalTax: 0,
    },
    houseProperty: { type: "NONE", rentalIncome: 0, municipalTaxes: 0, homeLoanInterest: 0 },
    otherIncome: { savingsInterest: 0, fdInterest: 0, rdInterest: 0, dividendIncome: 0, familyPension: 0, agricultureIncome: 0, otherSourcesIncome: 0 },
    businessIncome: { businessProfit: 0, professionalIncome: 0, presumptiveIncome: 0 },
    capitalGains: { equityStcg: 0, equityLtcg: 0, debtStcg: 0, debtLtcg: 0, propertyGain: 0, goldGain: 0, cryptoIncome: 0 },
    deductions: {
      section80C: 0, section80CCD1B: 0, section80DSelf: 0, isSelfOrFamilySenior: false, section80DParents: 0,
      isParentsSenior: false, section80E: 0, section80G: 0, employerNpsContribution: 0, otherDeductions: 0,
    },
  };
}

/** Age on 31 March at the end of the financial year — the date that decides senior-citizen slabs
 * ("60 at any time during the previous year"). Returns `null` for an unparsable year code. */
export function ageAtFinancialYearEnd(dateOfBirth: Date, financialYearCode: string): number | null {
  const match = /^(\d{4})-\d{2}$/.exec(financialYearCode);
  if (!match) return null;
  const endYear = Number(match[1]) + 1;
  let age = endYear - dateOfBirth.getUTCFullYear();
  // Anyone born after March (month index 2) has not had their birthday by 31 March.
  if (dateOfBirth.getUTCMonth() > 2) age -= 1;
  return Math.max(0, age);
}

/** Keeps only the latest Form 16 per employer TAN (re-uploads create new rows); records without a
 * TAN cannot be matched and are all kept. */
function latestForm16PerEmployer(records: PrefillForm16[]): PrefillForm16[] {
  const byTan = new Map<string, PrefillForm16>();
  const withoutTan: PrefillForm16[] = [];
  for (const record of records) {
    if (!record.tan) {
      withoutTan.push(record);
      continue;
    }
    const existing = byTan.get(record.tan);
    if (!existing || record.createdAt.getTime() > existing.createdAt.getTime()) byTan.set(record.tan, record);
  }
  return [...byTan.values(), ...withoutTan];
}

/** Builds a ready-to-calculate `TaxCalculationInput` from whatever documents the user has
 * imported. Annual totals come from the most authoritative source (Form 16, then AIS); monthly
 * salary slips supply the component split and are annualised only when no annual total exists. */
export function buildItrPrefill(source: ItrPrefillSource): ItrPrefill {
  const inputs = emptyTaxInputs(source.financialYearCode);
  const notes: string[] = [];
  const form16 = latestForm16PerEmployer(source.form16);
  const slips = source.salarySlips;
  const { ais } = source;

  if (source.dateOfBirth) {
    const age = ageAtFinancialYearEnd(source.dateOfBirth, source.financialYearCode);
    if (age !== null) inputs.personal.age = age;
  } else {
    notes.push("Age was assumed to be 30 — add your date of birth in your profile or edit the age below (it decides your slabs).");
  }

  // ---- Salary ----
  const form16Gross = sum(form16.map((f) => f.grossSalary));
  const annualGross = form16Gross > 0 ? form16Gross : ais && ais.salaryIncome > 0 ? ais.salaryIncome : null;
  const annualGrossSource = form16Gross > 0 ? "Form 16" : "AIS";

  const slipTotals = {
    basic: sum(slips.map((s) => s.basicSalary)),
    hra: sum(slips.map((s) => s.hra)),
    special: sum(slips.map((s) => s.specialAllowance)),
    bonus: sum(slips.map((s) => s.bonus)),
    commission: sum(slips.map((s) => s.commission)),
    other: sum(slips.map((s) => s.otherAllowances + s.conveyance + s.medicalAllowance + s.lta)),
  };
  const slipGross = slipTotals.basic + slipTotals.hra + slipTotals.special + slipTotals.bonus + slipTotals.commission + slipTotals.other;
  const slipMonths = new Set(slips.map((s, i) => s.month ?? `slip-${i}`)).size;

  let employeePfAnnual = 0;
  if (slips.length > 0 && slipGross > 0) {
    const factor = annualGross !== null ? annualGross / slipGross : 12 / slipMonths;
    const scale = (value: number) => Math.round(value * factor);
    inputs.salary.basicSalary = scale(slipTotals.basic);
    inputs.salary.hraReceived = scale(slipTotals.hra);
    inputs.salary.specialAllowance = scale(slipTotals.special);
    inputs.salary.bonus = scale(slipTotals.bonus);
    inputs.salary.commission = scale(slipTotals.commission);
    inputs.salary.otherAllowances = scale(slipTotals.other);
    inputs.salary.employerPf = scale(sum(slips.map((s) => s.employerPf)));
    employeePfAnnual = scale(sum(slips.map((s) => s.employeePf)));
    inputs.salary.employeePf = employeePfAnnual;
    inputs.salary.professionalTax = scale(sum(slips.map((s) => s.professionalTax)));

    if (annualGross !== null) {
      // Rounding each component can leave the total a few rupees off the authoritative annual figure.
      const drift =
        annualGross -
        (inputs.salary.basicSalary + inputs.salary.hraReceived + inputs.salary.specialAllowance + inputs.salary.bonus + inputs.salary.commission + inputs.salary.otherAllowances);
      inputs.salary.basicSalary += drift;
      notes.push(`Annual salary of ${inr(annualGross)} is from ${annualGrossSource}; the split into basic, HRA and allowances follows your salary slips.`);
    } else {
      notes.push(
        `Salary was estimated by annualising ${slipMonths} salary slip${slipMonths === 1 ? "" : "s"} (× ${Math.round((12 / slipMonths) * 100) / 100}). Upload Form 16 or AIS for the exact annual figure.`
      );
    }
  } else if (annualGross !== null) {
    inputs.salary.basicSalary = annualGross;
    notes.push(
      `Salary of ${inr(annualGross)} is from ${annualGrossSource} and was entered as basic salary. If you receive HRA, move that part into HRA and enter your rent paid to claim the exemption under the old regime.`
    );
  }

  const form16ProfessionalTax = sum(form16.map((f) => f.professionalTax));
  if (form16ProfessionalTax > 0) inputs.salary.professionalTax = form16ProfessionalTax;
  inputs.deductions.employerNpsContribution = sum(form16.map((f) => f.employerNpsContribution));

  if (employeePfAnnual > 0) {
    inputs.deductions.section80C = employeePfAnnual;
    notes.push(`Your employee PF contribution (${inr(employeePfAnnual)}) was counted under Section 80C — add your other 80C investments (ELSS, PPF, life insurance…).`);
  }
  const form16Deductions = sum(form16.map((f) => f.deductions));
  if (form16Deductions > 0) {
    notes.push(`Form 16 shows ${inr(form16Deductions)} of Chapter VI-A deductions through your employer — enter their split under Deductions.`);
  }

  // ---- Interest, dividend, business receipts (AIS) ----
  let businessReceipts = 0;
  if (ais) {
    inputs.otherIncome.fdInterest = ais.interestIncome;
    inputs.otherIncome.dividendIncome = ais.dividendIncome;
    if (ais.interestIncome > 0) {
      notes.push(`Interest of ${inr(ais.interestIncome)} from AIS was entered as fixed-deposit interest — move any savings-account part to "Savings interest" to claim Section 80TTA / 80TTB.`);
    }
    businessReceipts = ais.businessIncome;
    if (businessReceipts > 0) {
      notes.push(`AIS shows business / professional receipts of ${inr(businessReceipts)}. That is turnover, not profit — enter your income in the Business section.`);
    }
  }

  if (annualGross === null && slips.length === 0 && businessReceipts > 0) inputs.personal.employmentType = "BUSINESS";

  // ---- Capital gains (from recorded transactions) ----
  const gains = source.capitalGains;
  if (gains.length > 0) {
    const bucket = (predicate: (g: PrefillCapitalGain) => boolean) => Math.max(0, Math.round(sum(gains.filter(predicate).map((g) => g.gainAmount))));
    const isEquity = (g: PrefillCapitalGain) => g.assetType === "STOCK" || g.assetType === "MUTUAL_FUND";
    inputs.capitalGains.equityStcg = bucket((g) => isEquity(g) && g.termType === "SHORT");
    inputs.capitalGains.equityLtcg = bucket((g) => isEquity(g) && g.termType === "LONG");
    inputs.capitalGains.propertyGain = bucket((g) => g.assetType === "PROPERTY");
    inputs.capitalGains.goldGain = bucket((g) => g.assetType === "GOLD");
    inputs.capitalGains.cryptoIncome = bucket((g) => g.assetType === "CRYPTO");
    notes.push(
      `Capital gains come from your ${gains.length} recorded transaction${gains.length === 1 ? "" : "s"}. Mutual funds are treated as equity-oriented — move debt-fund gains to the debt fields. Net losses are not carried into the calculation.`
    );
  }

  return {
    inputs,
    sources: {
      form16: form16.length,
      salarySlips: slips.length,
      ais: ais !== null,
      form26as: source.hasForm26as,
      capitalGainsTransactions: gains.length,
    },
    businessReceipts,
    notes,
  };
}
