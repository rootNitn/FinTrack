import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/app-error";
import { reconciliationService } from "../reconciliation/reconciliation.service";
import { TaxCalculationInput, TaxComparisonResult } from "../tax/calculators/tax-calculator.types";
import { ItrDraftInput } from "./itr-filing.dto";
import { buildItrDraft } from "./itr-draft.builder";
import { buildItrPrefill } from "./itr-prefill.builder";
import { ItrDraft } from "./itr-filing.types";

type DecimalLike = { toNumber: () => number } | null | undefined;

function toNum(value: DecimalLike): number {
  return value ? value.toNumber() : 0;
}

/** "2025-26" -> "2026-27" — used only when the financial year row is no longer configured. */
function assessmentYearFromFinancialYear(code: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(code);
  if (!match) return code;
  const start = Number(match[1]) + 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export const itrFilingService = {
  /**
   * Builds ready-to-calculate tax inputs from the user's imported documents (AIS, Form 16, salary
   * slips, Form 26AS) and recorded capital-gain transactions, so the filing wizard can start from
   * "upload and go". Also returns the user's latest saved calculation, if any, so that returning
   * users can resume with their earlier answers. Read-only.
   */
  async prefill(userId: string, financialYearCode: string) {
    const [user, form16Records, salarySlips, ais, form26as, transactions, saved] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { dateOfBirth: true } }),
      prisma.form16Record.findMany({ where: { userId, financialYearCode } }),
      prisma.salarySlipRecord.findMany({ where: { userId, financialYearCode } }),
      prisma.aisRecord.findFirst({ where: { userId, financialYearCode }, orderBy: { createdAt: "desc" } }),
      prisma.form26ASRecord.findFirst({ where: { userId, financialYearCode }, select: { id: true } }),
      prisma.capitalGainsTransaction.findMany({ where: { userId, financialYearCode } }),
      prisma.taxCalculation.findFirst({ where: { userId, financialYearCode }, orderBy: { createdAt: "desc" } }),
    ]);

    const prefill = buildItrPrefill({
      financialYearCode,
      dateOfBirth: user?.dateOfBirth ?? null,
      form16: form16Records.map((f) => ({
        tan: f.tan,
        grossSalary: toNum(f.grossSalary),
        professionalTax: toNum(f.professionalTax),
        employerNpsContribution: toNum(f.employerNpsContribution),
        deductions: toNum(f.deductions),
        createdAt: f.createdAt,
      })),
      salarySlips: salarySlips.map((s) => ({
        month: s.month,
        basicSalary: toNum(s.basicSalary),
        hra: toNum(s.hra),
        specialAllowance: toNum(s.specialAllowance),
        conveyance: toNum(s.conveyance),
        medicalAllowance: toNum(s.medicalAllowance),
        lta: toNum(s.lta),
        bonus: toNum(s.bonus),
        commission: toNum(s.commission),
        otherAllowances: toNum(s.otherAllowances),
        employerPf: toNum(s.employerPf),
        employeePf: toNum(s.employeePf),
        professionalTax: toNum(s.professionalTax),
      })),
      ais: ais
        ? {
            salaryIncome: toNum(ais.salaryIncome),
            interestIncome: toNum(ais.interestIncome),
            dividendIncome: toNum(ais.dividendIncome),
            businessIncome: toNum(ais.businessIncome),
          }
        : null,
      hasForm26as: form26as !== null,
      capitalGains: transactions.map((t) => ({ assetType: t.assetType, termType: t.termType, gainAmount: toNum(t.gainAmount) })),
    });

    return {
      financialYearCode,
      ...prefill,
      saved: saved
        ? {
            id: saved.id,
            createdAt: saved.createdAt,
            selectedRegime: saved.selectedRegime,
            inputs: saved.inputs as unknown as TaxCalculationInput,
          }
        : null,
    };
  },

  /**
   * Builds the ITR-1 / ITR-2 data pack for a financial year from the user's latest saved tax
   * calculation and whatever Form 16 / Form 26AS / AIS / capital-gain data has been imported.
   * Read-only — nothing is persisted.
   */
  async buildDraft(userId: string, input: ItrDraftInput): Promise<ItrDraft> {
    const { financialYearCode } = input;

    const [calculation, financialYear, user, form16Records, form26as, ais, salarySlip, transactions, reconciliation] = await Promise.all([
      prisma.taxCalculation.findFirst({ where: { userId, financialYearCode }, orderBy: { createdAt: "desc" } }),
      prisma.taxFinancialYear.findUnique({ where: { code: financialYearCode } }),
      prisma.user.findUnique({ where: { id: userId }, select: { name: true, dateOfBirth: true } }),
      prisma.form16Record.findMany({ where: { userId, financialYearCode } }),
      prisma.form26ASRecord.findFirst({ where: { userId, financialYearCode }, orderBy: { createdAt: "desc" } }),
      prisma.aisRecord.findFirst({ where: { userId, financialYearCode }, orderBy: { createdAt: "desc" } }),
      prisma.salarySlipRecord.findFirst({ where: { userId, financialYearCode, pan: { not: null } }, select: { pan: true } }),
      prisma.capitalGainsTransaction.findMany({ where: { userId, financialYearCode }, orderBy: { saleDate: "asc" } }),
      reconciliationService.getReport(userId, financialYearCode),
    ]);

    if (!calculation) {
      throw AppError.notFound("No saved tax calculation found for this financial year. Save a calculation in the Tax Calculator first.");
    }
    if (!user) throw AppError.unauthorized();

    const result = calculation.result as unknown as TaxComparisonResult;
    const regime = input.regime ?? calculation.selectedRegime ?? result.recommendedRegime;

    return buildItrDraft({
      financialYearCode,
      assessmentYear: financialYear?.assessmentYear ?? assessmentYearFromFinancialYear(financialYearCode),
      regime,
      inputs: calculation.inputs as unknown as TaxCalculationInput,
      result,
      calculationSavedAt: calculation.createdAt,
      declarations: input.declarations,
      taxpayer: {
        name: user.name,
        dateOfBirth: user.dateOfBirth,
        pan: form16Records.find((f) => f.pan)?.pan ?? salarySlip?.pan ?? null,
      },
      form16: form16Records.map((f) => ({
        employerName: f.employerName,
        tan: f.tan,
        grossSalary: toNum(f.grossSalary),
        tdsDeducted: toNum(f.tdsDeducted),
        createdAt: f.createdAt,
      })),
      form26as: form26as
        ? {
            employerTds: toNum(form26as.employerTds),
            bankTds: toNum(form26as.bankTds),
            dividendTds: toNum(form26as.dividendTds),
            propertyTds: toNum(form26as.propertyTds),
            professionalIncomeTds: toNum(form26as.professionalIncomeTds),
            advanceTax: toNum(form26as.advanceTax),
            selfAssessmentTax: toNum(form26as.selfAssessmentTax),
          }
        : null,
      ais: ais
        ? {
            interestIncome: toNum(ais.interestIncome),
            dividendIncome: toNum(ais.dividendIncome),
            tcsAmount: toNum(ais.tcsAmount),
            advanceTax: toNum(ais.advanceTax),
          }
        : null,
      capitalGainsTransactions: transactions.map((t) => ({
        assetType: t.assetType,
        termType: t.termType,
        purchaseDate: t.purchaseDate,
        saleDate: t.saleDate,
        purchasePrice: toNum(t.purchasePrice),
        salePrice: toNum(t.salePrice),
        expenses: toNum(t.brokerage) + toNum(t.stampDuty) + toNum(t.transferCharges),
        gainAmount: toNum(t.gainAmount),
      })),
      reconciliationWarnings: [...reconciliation.aisWarnings, ...reconciliation.form26asWarnings],
      now: new Date(),
    });
  },
};
