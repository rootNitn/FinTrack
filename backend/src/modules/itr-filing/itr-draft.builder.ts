import { TaxRegimeType } from "@prisma/client";
import {
  EQUITY_LTCG_EXEMPTION,
  capHousePropertyLossForSetOff,
  computeHouseProperty,
  computeSalaryIncome,
  resolveAgeCategory,
} from "../tax/calculators/calculation-helpers.util";
import { RegimeResult, TaxCalculationInput, TaxComparisonResult } from "../tax/calculators/tax-calculator.types";
import { computeFilingDeadlines, roundToTen } from "./itr-deadlines.util";
import { ITR1_TOTAL_INCOME_LIMIT, determineItrForm } from "./itr-eligibility.util";
import {
  ITR_FORM_NAMES,
  ItrChecklistItem,
  ItrDeclarations,
  ItrDraft,
  ItrField,
  ItrFieldSource,
  ItrForm,
  ItrSection,
} from "./itr-filing.types";

export interface ItrForm16Source {
  employerName: string | null;
  tan: string | null;
  grossSalary: number;
  tdsDeducted: number;
  createdAt: Date;
}

export interface ItrForm26asSource {
  employerTds: number;
  bankTds: number;
  dividendTds: number;
  propertyTds: number;
  professionalIncomeTds: number;
  advanceTax: number;
  selfAssessmentTax: number;
}

export interface ItrAisSource {
  interestIncome: number;
  dividendIncome: number;
  tcsAmount: number;
  advanceTax: number;
}

export interface ItrCapitalGainTransaction {
  assetType: string;
  termType: string;
  purchaseDate: Date;
  saleDate: Date;
  purchasePrice: number;
  salePrice: number;
  expenses: number;
  gainAmount: number;
}

/** Everything the (pure) draft builder needs — all DB access happens in `itr-filing.service.ts`. */
export interface ItrDraftSource {
  financialYearCode: string;
  assessmentYear: string;
  regime: TaxRegimeType;
  inputs: TaxCalculationInput;
  result: TaxComparisonResult;
  calculationSavedAt: Date;
  declarations: ItrDeclarations;
  taxpayer: { name: string; dateOfBirth: Date | null; pan: string | null };
  form16: ItrForm16Source[];
  form26as: ItrForm26asSource | null;
  ais: ItrAisSource | null;
  capitalGainsTransactions: ItrCapitalGainTransaction[];
  reconciliationWarnings: string[];
  now: Date;
}

interface FieldOptions {
  reference?: string;
  note?: string;
  /** Skip the row entirely when the value is zero, to keep the schedule uncluttered. */
  optional?: boolean;
}

function field(label: string, value: number | string, source: ItrFieldSource, options: FieldOptions = {}): ItrField | null {
  if (options.optional && value === 0) return null;
  const result: ItrField = { label, value, source };
  if (options.reference) result.reference = options.reference;
  if (options.note) result.note = options.note;
  return result;
}

function compact(fields: Array<ItrField | null>): ItrField[] {
  return fields.filter((f): f is ItrField => f !== null);
}

function sum(values: number[]): number {
  return values.reduce((total, v) => total + v, 0);
}

function inr(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function formatDate(date: Date): string {
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${date.getUTCFullYear()}`;
}

/** Each Form 16 import creates a new record (re-uploads are not replaced), so keep only the most
 * recent record per employer TAN to avoid double-counting salary and TDS. Records without a TAN
 * cannot be matched and are all kept. */
export function dedupeForm16ByTan(records: ItrForm16Source[]): ItrForm16Source[] {
  const latestByTan = new Map<string, ItrForm16Source>();
  const withoutTan: ItrForm16Source[] = [];
  for (const record of records) {
    if (!record.tan) {
      withoutTan.push(record);
      continue;
    }
    const existing = latestByTan.get(record.tan);
    if (!existing || record.createdAt.getTime() > existing.createdAt.getTime()) latestByTan.set(record.tan, record);
  }
  return [...latestByTan.values(), ...withoutTan];
}

const ASSET_LABELS: Record<string, string> = {
  STOCK: "Equity shares",
  MUTUAL_FUND: "Mutual fund units",
  PROPERTY: "Land / building",
  GOLD: "Gold / other asset",
  CRYPTO: "Virtual digital asset",
};

function scheduleHint(assetType: string, termType: string): string {
  const isLong = termType === "LONG";
  switch (assetType) {
    case "STOCK":
      return isLong ? "Sec 112A (equity, STT paid)" : "Sec 111A (equity, STT paid)";
    case "MUTUAL_FUND":
      return isLong ? "Sec 112A if equity-oriented, else Sec 112" : "Sec 111A if equity-oriented, else slab rates";
    case "PROPERTY":
      return isLong ? "Sec 112 (land / building)" : "Slab rates (short-term)";
    case "CRYPTO":
      return "Schedule VDA (Sec 115BBH)";
    default:
      return isLong ? "Sec 112 (other asset)" : "Slab rates (short-term)";
  }
}

function residentialLabel(status: TaxCalculationInput["personal"]["residentialStatus"]): string {
  if (status === "RESIDENT") return "Resident";
  if (status === "NON_RESIDENT") return "Non-resident";
  return "Resident but not ordinarily resident (RNOR)";
}

interface DerivedFigures {
  regimeResult: RegimeResult;
  salary: {
    section17_1: number;
    section17_2: number;
    gross: number;
    hraExemption: number;
    gratuityExempt: number;
    leaveEncashmentExempt: number;
    exemptions: number;
    net: number;
    professionalTax: number;
    standardDeduction: number;
    chargeable: number;
  };
  house: ReturnType<typeof computeHouseProperty> & { chargeable: number };
  otherSources: number;
  chapterViaTotal: number;
  specialRateIncome: number;
  regularBusinessIncome: number;
  presumptiveIncome: number;
  businessIncome: number;
  totalIncome: number;
  taxesPaid: {
    tdsSalary: number;
    tdsSalarySource: ItrFieldSource;
    tdsOther: number;
    tcs: number;
    advanceTax: number;
    selfAssessmentTax: number;
    total: number;
  };
  netPayable: number;
}

function derive(source: ItrDraftSource, form16: ItrForm16Source[]): DerivedFigures {
  const { inputs, regime } = source;
  const regimeResult = regime === "OLD" ? source.result.old : source.result.new;
  const isOld = regime === "OLD";

  const comp = computeSalaryIncome(inputs.salary, inputs.deductions.employerNpsContribution, inputs.personal.state, isOld);
  const s = inputs.salary;
  const section17_1 =
    s.basicSalary + s.hraReceived + s.specialAllowance + s.bonus + s.commission + s.otherAllowances + s.gratuity + s.leaveEncashment;
  const section17_2 = s.perquisites + comp.employerRetiralTaxable;
  const gross = section17_1 + section17_2;
  const exemptions = comp.hraExemption + comp.gratuityExempt + comp.leaveEncashmentExempt;
  const net = gross - exemptions;
  const standardDeduction = regimeResult.deductionsApplied.find((d) => d.code === "STANDARD_DEDUCTION")?.allowed ?? 0;
  const chargeable = Math.max(0, net - s.professionalTax - standardDeduction);

  const houseCalc = computeHouseProperty(inputs.houseProperty, isOld);
  const house = { ...houseCalc, chargeable: capHousePropertyLossForSetOff(houseCalc.incomeOrLoss, isOld) };

  const o = inputs.otherIncome;
  const otherSources = o.savingsInterest + o.fdInterest + o.rdInterest + o.dividendIncome + o.familyPension + o.otherSourcesIncome;

  // The calculator books the standard deduction with the other deductions; in the ITR it belongs
  // to Schedule S (Sec 16(ia)), so it is excluded from the Chapter VI-A total.
  const chapterViaTotal = sum(regimeResult.deductionsApplied.filter((d) => d.code !== "STANDARD_DEDUCTION").map((d) => d.allowed));

  const cg = inputs.capitalGains;
  const specialRateIncome = cg.equityStcg + cg.equityLtcg + cg.debtLtcg + cg.propertyGain + cg.goldGain + cg.cryptoIncome;
  const regularBusinessIncome = inputs.businessIncome.businessProfit + inputs.businessIncome.professionalIncome;
  const presumptiveIncome = inputs.businessIncome.presumptiveIncome;
  const businessIncome = regularBusinessIncome + presumptiveIncome;

  const { form26as, ais } = source;
  const tdsSalary = form16.length > 0 ? sum(form16.map((f) => f.tdsDeducted)) : (form26as?.employerTds ?? 0);
  const tdsSalarySource: ItrFieldSource = form16.length > 0 ? "form16" : form26as ? "form26as" : "manual";
  const tdsOther = form26as ? form26as.bankTds + form26as.dividendTds + form26as.propertyTds + form26as.professionalIncomeTds : 0;
  const tcs = ais?.tcsAmount ?? 0;
  const advanceTax = form26as?.advanceTax || ais?.advanceTax || 0;
  const selfAssessmentTax = form26as?.selfAssessmentTax ?? 0;
  const taxesPaidTotal = tdsSalary + tdsOther + tcs + advanceTax + selfAssessmentTax;

  return {
    regimeResult,
    salary: {
      section17_1,
      section17_2,
      gross,
      hraExemption: comp.hraExemption,
      gratuityExempt: comp.gratuityExempt,
      leaveEncashmentExempt: comp.leaveEncashmentExempt,
      exemptions,
      net,
      professionalTax: s.professionalTax,
      standardDeduction,
      chargeable,
    },
    house,
    otherSources,
    chapterViaTotal,
    specialRateIncome,
    regularBusinessIncome,
    presumptiveIncome,
    businessIncome,
    totalIncome: regimeResult.taxableIncome + specialRateIncome,
    taxesPaid: { tdsSalary, tdsSalarySource, tdsOther, tcs, advanceTax, selfAssessmentTax, total: taxesPaidTotal },
    netPayable: roundToTen(regimeResult.totalTaxPayable - taxesPaidTotal),
  };
}

function buildGeneralSection(source: ItrDraftSource, form: ItrForm, windowLabel: string): ItrSection {
  const { inputs, regime, taxpayer } = source;
  const formName = ITR_FORM_NAMES[form];
  const ageCategory = resolveAgeCategory(inputs.personal.age);
  const ageLabel = ageCategory === "SUPER_SENIOR" ? "Super senior citizen (80+)" : ageCategory === "SENIOR" ? "Senior citizen (60–79)" : "Below 60";

  return {
    code: "GENERAL",
    title: "General information",
    description: "Personal details are pre-filled by the portal from your PAN profile — use these only to cross-check.",
    fields: compact([
      field("Assessment year", source.assessmentYear, "calculation"),
      field("Financial year (previous year)", source.financialYearCode, "calculation"),
      field("ITR form", formName, "derived"),
      field("Type of return", windowLabel, "derived"),
      field(
        "Tax regime",
        regime === "NEW" ? "New regime — Sec 115BAC(1A) (default)" : "Old regime (opt out of Sec 115BAC(1A))",
        "calculation",
        { note: regime === "OLD" ? "Select the opt-out option in the filing-status section, otherwise the portal applies the new regime." : undefined }
      ),
      field("Residential status", residentialLabel(inputs.personal.residentialStatus), "calculation"),
      field("Name", taxpayer.name, "profile", { note: "Must match your PAN record; the portal pre-fills it." }),
      field("PAN", taxpayer.pan ?? "As per your e-filing profile", taxpayer.pan ? "profile" : "manual", {
        note: taxpayer.pan ? "Read from your imported Form 16 / salary slip." : undefined,
      }),
      taxpayer.dateOfBirth ? field("Date of birth", formatDate(taxpayer.dateOfBirth), "profile") : null,
      field("Age category", ageLabel, "calculation"),
    ]),
  };
}

function buildSalarySection(d: DerivedFigures): ItrSection | null {
  if (d.salary.gross <= 0) return null;
  const s = d.salary;
  return {
    code: "SCHEDULE_S",
    title: "Schedule S — Income from salary",
    description: "Enter these under Income from Salary / Pension. Employer-wise TAN and TDS are listed under Schedule TDS.",
    fields: compact([
      field("Salary as per Sec 17(1)", s.section17_1, "calculation", { reference: "Sec 17(1)", note: "Basic, HRA, allowances, bonus, commission, gratuity and leave encashment (gross)." }),
      field("Value of perquisites", s.section17_2, "calculation", { reference: "Sec 17(2)", optional: true }),
      field("Gross salary", s.gross, "derived"),
      field("HRA exemption", s.hraExemption, "calculation", { reference: "Sec 10(13A)", optional: true }),
      field("Gratuity exemption", s.gratuityExempt, "calculation", { reference: "Sec 10(10)", optional: true }),
      field("Leave encashment exemption", s.leaveEncashmentExempt, "calculation", { reference: "Sec 10(10AA)", optional: true }),
      field("Net salary", s.net, "derived"),
      field("Standard deduction", s.standardDeduction, "calculation", { reference: "Sec 16(ia)", optional: true }),
      field("Professional tax", s.professionalTax, "calculation", { reference: "Sec 16(iii)", optional: true }),
      field("Income chargeable under the head Salaries", s.chargeable, "derived"),
    ]),
  };
}

function buildHousePropertySection(source: ItrDraftSource, d: DerivedFigures): ItrSection | null {
  const house = source.inputs.houseProperty;
  if (house.type === "NONE") return null;
  const isOld = source.regime === "OLD";
  const lossNote =
    d.house.incomeOrLoss < 0 && d.house.chargeable !== d.house.incomeOrLoss
      ? isOld
        ? "Loss set off against other heads is capped at ₹2,00,000 under the old regime."
        : "The new regime does not allow house property loss to be set off against other income."
      : undefined;
  const selfOccupiedNote =
    house.type === "SELF_OCCUPIED" && !isOld && house.homeLoanInterest > 0
      ? "Interest on a self-occupied property is not deductible under the new regime."
      : undefined;

  return {
    code: "SCHEDULE_HP",
    title: "Schedule HP — Income from house property",
    description:
      house.type === "LET_OUT" ? "Let-out property. Add tenant details in the portal if asked." : "Self-occupied property (annual value is nil).",
    fields: compact([
      field("Type of house property", house.type === "LET_OUT" ? "Let out" : "Self-occupied", "calculation"),
      field("Gross rent received / receivable", house.rentalIncome, "calculation", { optional: true }),
      field("Tax paid to local authorities", house.municipalTaxes, "calculation", { reference: "Sec 23(1)(a)", optional: true }),
      field("Annual value", d.house.netAnnualValue, "derived", { reference: "Sec 23" }),
      field("Standard deduction (30%)", d.house.standardDeduction30Percent, "derived", { reference: "Sec 24(a)", optional: true }),
      field("Interest on borrowed capital", d.house.interestDeduction, "calculation", { reference: "Sec 24(b)", note: selfOccupiedNote, optional: !selfOccupiedNote }),
      field("Income / (loss) from house property", d.house.incomeOrLoss, "derived"),
      field("Amount taken to total income", d.house.chargeable, "derived", { note: lossNote }),
      source.declarations.multipleHouseProperties
        ? field("Additional properties", "Add each other property as a separate entry in the portal", "manual", {
            note: "Figures above cover only the property in your saved calculation.",
          })
        : null,
    ]),
  };
}

function buildCapitalGainsSection(source: ItrDraftSource, form: ItrForm): ItrSection | null {
  const cg = source.inputs.capitalGains;
  const reportable = cg.equityStcg + cg.debtStcg + cg.equityLtcg + cg.debtLtcg + cg.propertyGain + cg.goldGain;
  const transactions = source.capitalGainsTransactions;
  if (reportable <= 0 && transactions.length === 0) return null;

  const taxableLtcg112a = Math.max(0, cg.equityLtcg - EQUITY_LTCG_EXEMPTION);
  const fields = compact([
    field("Short-term gain — equity shares / equity funds (STT paid)", cg.equityStcg, "calculation", { reference: "Sec 111A · 20%", optional: true }),
    field("Short-term gain — other assets (debt funds etc.)", cg.debtStcg, "calculation", { reference: "Slab rates", optional: true }),
    field("Long-term gain — equity shares / equity funds (STT paid)", cg.equityLtcg, "calculation", {
      reference: "Sec 112A · 12.5%",
      note: `First ${inr(EQUITY_LTCG_EXEMPTION)} is exempt; taxable portion ${inr(taxableLtcg112a)}. Enter scrip-wise details or upload your broker's statement in Schedule 112A.`,
      optional: true,
    }),
    field("Long-term gain — debt funds / other assets", cg.debtLtcg, "calculation", { reference: "Sec 112 · 12.5%", optional: true }),
    field("Long-term gain — land / building", cg.propertyGain, "calculation", {
      reference: "Sec 112 · 12.5%",
      note: "Keep the sale/purchase deeds and cost of improvement handy; the portal asks for both dates and amounts.",
      optional: true,
    }),
    field("Long-term gain — gold / other assets", cg.goldGain, "calculation", { reference: "Sec 112 · 12.5%", optional: true }),
    field("Total capital gains (excluding virtual digital assets)", reportable, "derived"),
    (form === "ITR-1" || form === "ITR-4") && cg.equityLtcg > 0
      ? field(`Where to enter in ${form}`, "Long-term capital gains u/s 112A", "derived", { note: `${form} accepts only this single capital-gain line.` })
      : null,
  ]);

  const table =
    transactions.length > 0
      ? {
          columns: ["Asset", "Term", "Purchase date", "Sale date", "Cost (₹)", "Sale value (₹)", "Expenses (₹)", "Gain / (loss) (₹)", "Report under"],
          rows: transactions.map((t) => [
            ASSET_LABELS[t.assetType] ?? t.assetType,
            t.termType === "LONG" ? "Long-term" : "Short-term",
            formatDate(t.purchaseDate),
            formatDate(t.saleDate),
            t.purchasePrice,
            t.salePrice,
            t.expenses,
            t.gainAmount,
            scheduleHint(t.assetType, t.termType),
          ]),
        }
      : undefined;

  return {
    code: "SCHEDULE_CG",
    title: "Schedule CG — Capital gains",
    description: "Summary figures come from your saved tax calculation; transaction rows are from the Capital Gains calculator.",
    fields,
    table,
  };
}

function buildVdaSection(source: ItrDraftSource, d: DerivedFigures): ItrSection | null {
  const crypto = source.inputs.capitalGains.cryptoIncome;
  if (crypto <= 0) return null;
  return {
    code: "SCHEDULE_VDA",
    title: "Schedule VDA — Virtual digital assets",
    fields: compact([
      field("Income from transfer of virtual digital assets", crypto, "calculation", {
        reference: "Sec 115BBH · 30%",
        note: "Only the cost of acquisition is deductible; losses cannot be set off. TDS u/s 194S appears in Form 26AS.",
      }),
      field("Tax at 30%", d.regimeResult.capitalGainsTax.cryptoTax, "derived"),
    ]),
  };
}

function buildOtherSourcesSection(source: ItrDraftSource, d: DerivedFigures): ItrSection | null {
  const o = source.inputs.otherIncome;
  if (d.otherSources <= 0) return null;
  return {
    code: "SCHEDULE_OS",
    title: "Schedule OS — Income from other sources",
    fields: compact([
      field("Interest — savings bank accounts", o.savingsInterest, "calculation", { optional: true }),
      field("Interest — fixed deposits", o.fdInterest, "calculation", { optional: true }),
      field("Interest — recurring deposits", o.rdInterest, "calculation", { optional: true }),
      field("Dividend income", o.dividendIncome, "calculation", { optional: true }),
      field("Family pension", o.familyPension, "calculation", {
        note: "The Sec 57(iia) deduction on family pension is not applied in your calculation; claim it in the portal if eligible.",
        optional: true,
      }),
      field("Any other income", o.otherSourcesIncome, "calculation", { optional: true }),
      field("Total income from other sources", d.otherSources, "derived"),
    ]),
  };
}

function buildExemptIncomeSection(source: ItrDraftSource): ItrSection | null {
  const agriculture = source.inputs.otherIncome.agricultureIncome;
  if (agriculture <= 0) return null;
  return {
    code: "SCHEDULE_EI",
    title: "Schedule EI — Exempt income",
    fields: compact([field("Agricultural income (net)", agriculture, "calculation", { reference: "Sec 10(1)" })]),
  };
}

function buildChapterViaSection(source: ItrDraftSource, d: DerivedFigures): ItrSection | null {
  const rows = d.regimeResult.deductionsApplied.filter((x) => x.code !== "STANDARD_DEDUCTION" && (x.claimed > 0 || x.allowed > 0));
  if (rows.length === 0) return null;
  const donations = d.regimeResult.deductionsApplied.find((x) => x.code === "SEC_80G");
  return {
    code: "SCHEDULE_VIA",
    title: "Schedule VI-A — Deductions",
    description:
      source.regime === "NEW"
        ? "Most Chapter VI-A deductions are not available under the new regime — only the 'Allowed' column can be claimed."
        : "Enter the 'Allowed' amount against each section.",
    fields: compact([
      field("Total deductions under Chapter VI-A", d.chapterViaTotal, "derived"),
      donations && donations.allowed > 0
        ? field("Sec 80G donations", "Enter donee name, PAN and amount in Schedule 80G", "manual", { note: "Keep your donation receipts ready." })
        : null,
    ]),
    table: {
      columns: ["Section", "Claimed (₹)", "Allowed (₹)"],
      rows: rows.map((x) => [x.label, x.claimed, x.allowed]),
    },
  };
}

function buildBusinessSection(source: ItrDraftSource, d: DerivedFigures, form: ItrForm): ItrSection | null {
  if (d.businessIncome <= 0) return null;
  const b = source.inputs.businessIncome;

  if (form === "ITR-4") {
    return {
      code: "SCHEDULE_BP",
      title: "Business / profession — presumptive income",
      description: "Report under Presumptive Income from Business & Profession (Sec 44AD / 44ADA / 44AE).",
      fields: compact([
        field("Presumptive income declared", b.presumptiveIncome, "calculation", {
          reference: "Sec 44AD / 44ADA / 44AE",
          note: "Must be at least 6% (digital receipts) or 8% of turnover under Sec 44AD, or 50% of gross receipts under Sec 44ADA.",
        }),
        field("Gross turnover / receipts", "Enter from your records", "manual", {
          note: "Turnover is not stored in your calculation — split it by mode of receipt (bank / digital / cash) in the portal.",
        }),
        field("Business details", "Trade name, nature of business and business code", "manual"),
      ]),
    };
  }

  return {
    code: "SCHEDULE_BP",
    title: "Schedule BP — Business / profession",
    description:
      "Income from business or profession. ITR-3 also needs the profit & loss account and balance sheet from your books — they are not auto-filled.",
    fields: compact([
      field("Net profit from business", b.businessProfit, "calculation", { reference: "Sec 28", optional: true }),
      field("Net income from profession", b.professionalIncome, "calculation", { reference: "Sec 28", optional: true }),
      field("Presumptive income", b.presumptiveIncome, "calculation", { reference: "Sec 44AD / 44ADA / 44AE", optional: true }),
      field("Total income from business / profession", d.businessIncome, "derived"),
    ]),
  };
}

function buildTotalIncomeSection(source: ItrDraftSource, d: DerivedFigures): ItrSection {
  const cg = source.inputs.capitalGains;
  const r = d.regimeResult;
  return {
    code: "PART_B_TI",
    title: "Part B-TI — Computation of total income",
    fields: compact([
      field("Income from salaries", d.salary.chargeable, "derived"),
      field("Income from house property", d.house.chargeable, "derived"),
      field("Profits and gains of business or profession", d.businessIncome, "derived", { optional: true }),
      field("Short-term capital gains taxed at slab rates", cg.debtStcg, "calculation", { optional: true }),
      field("Income from other sources", d.otherSources, "derived", { optional: true }),
      field(
        "Gross total income (normal-rate income)",
        d.salary.chargeable + d.house.chargeable + d.businessIncome + cg.debtStcg + d.otherSources,
        "derived"
      ),
      field("Less: deductions under Chapter VI-A", d.chapterViaTotal, "derived", { optional: true }),
      field("Total income taxed at slab rates", r.taxableIncome, "calculation"),
      field("Short-term capital gains — Sec 111A", cg.equityStcg, "calculation", { optional: true }),
      field("Long-term capital gains — Sec 112A", cg.equityLtcg, "calculation", { optional: true }),
      field("Long-term capital gains — Sec 112", cg.debtLtcg + cg.propertyGain + cg.goldGain, "calculation", { optional: true }),
      field("Virtual digital asset income — Sec 115BBH", cg.cryptoIncome, "calculation", { optional: true }),
      field("Total income (rounded to ₹10, Sec 288B)", roundToTen(d.totalIncome), "derived"),
    ]),
  };
}

function buildTaxComputationSection(d: DerivedFigures): ItrSection {
  const r = d.regimeResult;
  return {
    code: "PART_B_TTI",
    title: "Part B-TTI — Tax computation",
    description: "Interest (Sec 234A/B/C) and the late fee (Sec 234F) are calculated by the portal on submission.",
    fields: compact([
      field("Tax on income at slab rates", r.taxOnSlabIncome, "calculation"),
      field("Tax on special-rate income (capital gains / VDA)", r.capitalGainsTax.totalSpecialRateTax, "calculation", { optional: true }),
      field("Less: rebate u/s 87A", r.rebateAmount, "calculation", { optional: true }),
      field("Surcharge", r.surchargeAmount, "calculation", { optional: true }),
      field("Health & education cess", r.cessAmount, "calculation"),
      field("Total tax liability", r.totalTaxPayable, "calculation"),
      field("Less: taxes paid (TDS, TCS, advance & self-assessment tax)", d.taxesPaid.total, "derived"),
      field(d.netPayable >= 0 ? "Net tax payable (rounded to ₹10)" : "Refund due (rounded to ₹10)", Math.abs(d.netPayable), "derived", {
        note: d.netPayable > 0 ? "Pay this before submitting the return." : undefined,
      }),
    ]),
  };
}

function buildTdsSection(source: ItrDraftSource, d: DerivedFigures, form16: ItrForm16Source[]): ItrSection {
  const f = source.form26as;
  const note =
    d.taxesPaid.tdsSalarySource === "manual"
      ? "No Form 16 or Form 26AS imported — import them or read the figure from your Form 26AS on the portal."
      : undefined;
  return {
    code: "SCHEDULE_TDS",
    title: "Schedule TDS / TCS — Tax deducted at source",
    description: "The portal pre-fills deductor-wise TDS from Form 26AS — confirm each entry matches the totals below.",
    fields: compact([
      field("TDS on salary", d.taxesPaid.tdsSalary, d.taxesPaid.tdsSalarySource, { reference: "Schedule TDS1", note }),
      field("TDS on income other than salary", d.taxesPaid.tdsOther, "form26as", { reference: "Schedule TDS2", optional: true }),
      field("— Bank interest", f?.bankTds ?? 0, "form26as", { optional: true }),
      field("— Dividend", f?.dividendTds ?? 0, "form26as", { optional: true }),
      field("— Property sale / rent", f?.propertyTds ?? 0, "form26as", { optional: true }),
      field("— Professional income", f?.professionalIncomeTds ?? 0, "form26as", { optional: true }),
      field("Tax collected at source (TCS)", d.taxesPaid.tcs, "ais", { reference: "Schedule TCS", optional: true }),
    ]),
    table:
      form16.length > 0
        ? {
            columns: ["Employer", "TAN", "Gross salary (₹)", "TDS deducted (₹)"],
            rows: form16.map((x) => [x.employerName ?? "—", x.tan ?? "—", x.grossSalary, x.tdsDeducted]),
          }
        : undefined,
  };
}

function buildAdvanceTaxSection(d: DerivedFigures): ItrSection | null {
  if (d.taxesPaid.advanceTax <= 0 && d.taxesPaid.selfAssessmentTax <= 0) return null;
  return {
    code: "SCHEDULE_IT",
    title: "Schedule IT — Advance tax & self-assessment tax",
    description: "Enter the BSR code, date of deposit and challan serial number for each payment (shown in Part C of Form 26AS).",
    fields: compact([
      field("Advance tax paid", d.taxesPaid.advanceTax, "form26as", { optional: true }),
      field("Self-assessment tax paid", d.taxesPaid.selfAssessmentTax, "form26as", { optional: true }),
    ]),
  };
}

function buildSteps(form: ItrForm, assessmentYear: string, regime: TaxRegimeType, netPayable: number): string[] {
  const formName = ITR_FORM_NAMES[form];
  return [
    "Log in at incometax.gov.in with your PAN and go to e-File → Income Tax Returns → File Income Tax Return.",
    `Choose Assessment Year ${assessmentYear}, mode "Online", status "Individual", then select ${formName}.`,
    "Let the portal pre-fill your personal details, salary, TDS and AIS data, then compare each schedule with the values in this pack.",
    regime === "NEW"
      ? "Keep the default new tax regime (Sec 115BAC(1A))."
      : "Opt out of the new regime (Sec 115BAC(1A)) in the filing-status section so that the old regime applies.",
    "Correct any pre-filled figure that differs from this pack — keep Form 16, Form 26AS and AIS handy as proof.",
    netPayable > 0
      ? "Pay the balance tax through e-Pay Tax (self-assessment tax) and add the challan details in Schedule IT."
      : "Make sure the bank account for your refund is pre-validated in the portal.",
    "Preview the return, submit it, and e-verify within 30 days (Aadhaar OTP, net banking or DSC) — the return is not complete until it is verified.",
  ];
}

function buildChecklist(source: ItrDraftSource, d: DerivedFigures, form16: ItrForm16Source[], form: ItrForm): ItrChecklistItem[] {
  const items: ItrChecklistItem[] = [
    {
      id: "calculation",
      status: "ok",
      title: "Saved tax calculation found",
      detail: `Using your calculation saved on ${formatDate(source.calculationSavedAt)}. Re-save it after any change to income or deductions.`,
    },
  ];
  const { inputs, declarations, ais, form26as } = source;

  if (form === "ITR-3") {
    items.push({
      id: "books-of-account",
      status: "action",
      title: "Have your books of account ready",
      detail:
        "ITR-3 needs the profit & loss account and balance sheet figures from your books. If a tax audit applies (Sec 44AB), the due date is 31 October.",
    });
  }
  if (form === "ITR-4") {
    items.push({
      id: "presumptive-limits",
      status: "action",
      title: "Confirm your turnover is within the presumptive limits",
      detail:
        "ITR-4 is valid only if turnover is up to ₹2 crore (Sec 44AD) or gross receipts up to ₹50 lakh (Sec 44ADA); the limits rise to ₹3 crore / ₹75 lakh when cash receipts are 5% or less.",
    });
  }

  if (d.salary.gross > 0) {
    items.push(
      form16.length > 0
        ? { id: "form16", status: "ok", title: "Form 16 imported", detail: `${form16.length} employer record(s) used for TDS on salary.` }
        : {
            id: "form16",
            status: "warning",
            title: "Form 16 not imported",
            detail: "Import your Form 16 so employer TAN and TDS on salary are filled in accurately.",
            route: "/tax/imports",
          }
    );
  }

  items.push(
    form26as
      ? { id: "form26as", status: "ok", title: "Form 26AS imported", detail: "TDS and advance-tax figures are taken from it." }
      : {
          id: "form26as",
          status: "warning",
          title: "Form 26AS not imported",
          detail: "Without it, TDS other than salary and advance/self-assessment tax show as zero. Import it to claim full credit.",
          route: "/tax/imports",
        },
    ais
      ? { id: "ais", status: "ok", title: "AIS imported", detail: "Used to cross-check interest, dividend and TCS." }
      : {
          id: "ais",
          status: "warning",
          title: "AIS not imported",
          detail: "The Annual Information Statement shows what the tax department already knows about your income. Import it to avoid mismatches.",
          route: "/tax/imports",
        }
  );

  for (const [index, warning] of source.reconciliationWarnings.entries()) {
    items.push({ id: `reconciliation-${index}`, status: "warning", title: "Document mismatch", detail: warning, route: "/tax/imports" });
  }

  const form16Gross = sum(form16.map((x) => x.grossSalary));
  if (form16.length > 0 && Math.abs(d.salary.gross - form16Gross) > Math.max(1000, form16Gross * 0.02)) {
    items.push({
      id: "salary-vs-form16",
      status: "warning",
      title: "Salary differs from Form 16",
      detail: `Your calculation has gross salary of ${inr(d.salary.gross)} but Form 16 shows ${inr(form16Gross)}. Verify before filing.`,
      route: "/tax/calculator",
    });
  }

  const o = inputs.otherIncome;
  const declaredInterest = o.savingsInterest + o.fdInterest + o.rdInterest;
  if (ais && ais.interestIncome - declaredInterest > 1000) {
    items.push({
      id: "interest-vs-ais",
      status: "warning",
      title: "Interest income lower than AIS",
      detail: `AIS shows ${inr(ais.interestIncome)} of interest but your calculation has ${inr(declaredInterest)}. Under-reporting can trigger a notice.`,
      route: "/tax/calculator",
    });
  }
  if (ais && ais.dividendIncome - o.dividendIncome > 1000) {
    items.push({
      id: "dividend-vs-ais",
      status: "warning",
      title: "Dividend income lower than AIS",
      detail: `AIS shows ${inr(ais.dividendIncome)} of dividends but your calculation has ${inr(o.dividendIncome)}.`,
      route: "/tax/calculator",
    });
  }

  const cg = inputs.capitalGains;
  const calculationGains = cg.equityStcg + cg.debtStcg + cg.equityLtcg + cg.debtLtcg + cg.propertyGain + cg.goldGain + cg.cryptoIncome;
  if (source.capitalGainsTransactions.length > 0) {
    const transactionGains = sum(source.capitalGainsTransactions.map((t) => t.gainAmount));
    if (Math.abs(transactionGains - calculationGains) > Math.max(1000, Math.abs(transactionGains) * 0.01)) {
      items.push({
        id: "capital-gains-vs-transactions",
        status: "warning",
        title: "Capital gains differ from your transactions",
        detail: `Transactions total ${inr(transactionGains)} but your saved calculation has ${inr(calculationGains)}. Update the calculator and save again.`,
        route: "/tax/capital-gains",
      });
    }
  }

  const headsTotal = Math.max(0, d.salary.chargeable + d.house.chargeable + cg.debtStcg + d.otherSources + d.businessIncome - d.chapterViaTotal);
  if (Math.abs(headsTotal - d.regimeResult.taxableIncome) > 1) {
    items.push({
      id: "heads-vs-calculation",
      status: "warning",
      title: "Saved calculation looks out of date",
      detail: "Income by head does not add up to the saved taxable income. Open the calculator, review and save it again.",
      route: "/tax/calculator",
    });
  }

  if (d.netPayable > 0) {
    items.push({
      id: "tax-payable",
      status: "action",
      title: `Pay ${inr(d.netPayable)} before you submit`,
      detail: "Pay it as self-assessment tax (e-Pay Tax → Challan 280) and add the challan in Schedule IT.",
    });
  } else if (d.netPayable < 0) {
    items.push({
      id: "refund",
      status: "ok",
      title: `Refund of ${inr(-d.netPayable)} expected`,
      detail: "Make sure your bank account is pre-validated in the portal so the refund can be credited.",
    });
  } else {
    items.push({ id: "no-tax", status: "ok", title: "No tax payable or refundable", detail: "Taxes paid cover your liability." });
  }

  if (form === "ITR-2" && d.totalIncome > ITR1_TOTAL_INCOME_LIMIT) {
    items.push({
      id: "schedule-al",
      status: "action",
      title: "Schedule AL (assets & liabilities) is mandatory",
      detail: "Total income above ₹50 lakh requires you to disclose your assets and liabilities.",
    });
  }
  if (declarations.foreignAssetsOrIncome) {
    items.push({
      id: "schedule-fa",
      status: "action",
      title: "Foreign assets / income need extra schedules",
      detail: "Fill Schedule FA (foreign assets) and Schedule FSI / TR if you have foreign income. They are not part of this pack.",
    });
  }
  if (declarations.broughtForwardLosses) {
    items.push({
      id: "schedule-losses",
      status: "action",
      title: "Enter brought-forward losses",
      detail: "Fill Schedules BFLA and CFL with losses from earlier years; they are not part of this pack.",
    });
  }

  return items;
}

/** Turns a saved tax calculation plus imported documents into a schedule-wise ITR-1 / ITR-2 /
 * ITR-3 / ITR-4 data pack. Pure — no I/O — so it can be unit tested; see `itr-filing.service.ts`
 * for data loading. */
export function buildItrDraft(source: ItrDraftSource): ItrDraft {
  const form16 = dedupeForm16ByTan(source.form16);
  const d = derive(source, form16);

  const recommendation = determineItrForm({
    residentialStatus: source.inputs.personal.residentialStatus,
    totalIncome: d.totalIncome,
    regularBusinessIncome: d.regularBusinessIncome,
    presumptiveIncome: d.presumptiveIncome,
    agricultureIncome: source.inputs.otherIncome.agricultureIncome,
    capitalGains: source.inputs.capitalGains,
    declarations: source.declarations,
  });

  const deadlines = computeFilingDeadlines(source.assessmentYear, d.totalIncome, source.now);
  const windowLabel =
    deadlines?.window === "BELATED"
      ? "Belated return — Sec 139(4)"
      : deadlines?.window === "UPDATED_RETURN_ONLY"
        ? "Updated return — Sec 139(8A)"
        : "Original return — Sec 139(1)";

  const sections = [
    buildGeneralSection(source, recommendation.form, windowLabel),
    buildSalarySection(d),
    buildHousePropertySection(source, d),
    buildBusinessSection(source, d, recommendation.form),
    buildCapitalGainsSection(source, recommendation.form),
    buildVdaSection(source, d),
    buildOtherSourcesSection(source, d),
    buildExemptIncomeSection(source),
    buildChapterViaSection(source, d),
    buildTotalIncomeSection(source, d),
    buildTaxComputationSection(d),
    buildTdsSection(source, d, form16),
    buildAdvanceTaxSection(d),
  ].filter((section): section is ItrSection => section !== null);

  return {
    financialYearCode: source.financialYearCode,
    assessmentYear: source.assessmentYear,
    regime: source.regime,
    recommendation,
    summary: {
      totalIncome: roundToTen(d.totalIncome),
      totalTaxLiability: d.regimeResult.totalTaxPayable,
      taxesPaid: d.taxesPaid.total,
      netPayable: d.netPayable,
    },
    sections,
    checklist: buildChecklist(source, d, form16, recommendation.form),
    deadlines,
    steps: buildSteps(recommendation.form, source.assessmentYear, source.regime, d.netPayable),
    calculationSavedAt: source.calculationSavedAt.toISOString(),
  };
}
