import { TaxRegimeType } from "@prisma/client";

export type ItrForm = "ITR-1" | "ITR-2" | "ITR-3" | "ITR-4";

export const ITR_FORM_NAMES: Record<ItrForm, string> = {
  "ITR-1": "ITR-1 (Sahaj)",
  "ITR-2": "ITR-2",
  "ITR-3": "ITR-3",
  "ITR-4": "ITR-4 (Sugam)",
};

/** Yes/no answers the app cannot infer from saved data but that decide which ITR form applies. */
export interface ItrDeclarations {
  multipleHouseProperties: boolean;
  foreignAssetsOrIncome: boolean;
  companyDirector: boolean;
  unlistedEquityShares: boolean;
  broughtForwardLosses: boolean;
}

export const DEFAULT_ITR_DECLARATIONS: ItrDeclarations = {
  multipleHouseProperties: false,
  foreignAssetsOrIncome: false,
  companyDirector: false,
  unlistedEquityShares: false,
  broughtForwardLosses: false,
};

export interface ItrEligibilityCheck {
  code: string;
  label: string;
  /** `true` when this condition is compatible with the simplified forms (ITR-1 / ITR-4). */
  passed: boolean;
  detail: string;
}

export interface ItrFormRecommendation {
  form: ItrForm;
  title: string;
  reasons: string[];
  checks: ItrEligibilityCheck[];
}

export type ItrFieldSource = "calculation" | "form16" | "form26as" | "ais" | "capital-gains" | "profile" | "derived" | "manual";

export interface ItrField {
  label: string;
  value: number | string;
  source: ItrFieldSource;
  /** Statutory reference / schedule line, e.g. "Sec 16(ia)". */
  reference?: string;
  note?: string;
}

export interface ItrTable {
  columns: string[];
  rows: Array<Array<string | number>>;
}

export interface ItrSection {
  code: string;
  title: string;
  description?: string;
  fields: ItrField[];
  table?: ItrTable;
}

export type ItrChecklistStatus = "ok" | "warning" | "action";

export interface ItrChecklistItem {
  id: string;
  status: ItrChecklistStatus;
  title: string;
  detail: string;
  /** In-app route the user can follow to fix the item. */
  route?: string;
}

export type ItrFilingWindow = "ON_TIME" | "BELATED" | "UPDATED_RETURN_ONLY";

export interface ItrDeadlines {
  dueDate: string;
  belatedDeadline: string;
  window: ItrFilingWindow;
  message: string;
}

export interface ItrSummary {
  totalIncome: number;
  totalTaxLiability: number;
  taxesPaid: number;
  /** Positive = tax still payable, negative = refund due (both rounded to ₹10 as per Sec 288B). */
  netPayable: number;
}

export interface ItrDraft {
  financialYearCode: string;
  assessmentYear: string;
  regime: TaxRegimeType;
  recommendation: ItrFormRecommendation;
  summary: ItrSummary;
  sections: ItrSection[];
  checklist: ItrChecklistItem[];
  deadlines: ItrDeadlines | null;
  steps: string[];
  calculationSavedAt: string;
}
