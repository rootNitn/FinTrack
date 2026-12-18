import { TaxCalculationInput, TaxRegime } from '../tax.model';

export type ItrForm = 'ITR-1' | 'ITR-2' | 'ITR-3' | 'ITR-4';

export const ITR_FORM_NAMES: Record<ItrForm, string> = {
  'ITR-1': 'ITR-1 (Sahaj)',
  'ITR-2': 'ITR-2',
  'ITR-3': 'ITR-3',
  'ITR-4': 'ITR-4 (Sugam)',
};

export interface ItrDeclarations {
  multipleHouseProperties: boolean;
  foreignAssetsOrIncome: boolean;
  companyDirector: boolean;
  unlistedEquityShares: boolean;
  broughtForwardLosses: boolean;
}

export interface ItrDraftRequest {
  financialYearCode: string;
  regime?: TaxRegime;
  declarations: ItrDeclarations;
}

export interface ItrEligibilityCheck {
  code: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ItrFormRecommendation {
  form: ItrForm;
  title: string;
  reasons: string[];
  checks: ItrEligibilityCheck[];
}

export interface ItrPrefill {
  financialYearCode: string;
  inputs: TaxCalculationInput;
  sources: {
    form16: number;
    salarySlips: number;
    ais: boolean;
    form26as: boolean;
    capitalGainsTransactions: number;
  };
  businessReceipts: number;
  notes: string[];
  saved: {
    id: string;
    createdAt: string;
    selectedRegime: TaxRegime | null;
    inputs: TaxCalculationInput;
  } | null;
}

export type ItrFieldSource = 'calculation' | 'form16' | 'form26as' | 'ais' | 'capital-gains' | 'profile' | 'derived' | 'manual';

export interface ItrField {
  label: string;
  value: number | string;
  source: ItrFieldSource;
  reference?: string;
  note?: string;
}

export interface ItrSection {
  code: string;
  title: string;
  description?: string;
  fields: ItrField[];
  table?: { columns: string[]; rows: Array<Array<string | number>> };
}

export interface ItrChecklistItem {
  id: string;
  status: 'ok' | 'warning' | 'action';
  title: string;
  detail: string;
  route?: string;
}

export interface ItrDeadlines {
  dueDate: string;
  belatedDeadline: string;
  window: 'ON_TIME' | 'BELATED' | 'UPDATED_RETURN_ONLY';
  message: string;
}

export interface ItrDraft {
  financialYearCode: string;
  assessmentYear: string;
  regime: TaxRegime;
  recommendation: ItrFormRecommendation;
  summary: {
    totalIncome: number;
    totalTaxLiability: number;
    taxesPaid: number;
    netPayable: number;
  };
  sections: ItrSection[];
  checklist: ItrChecklistItem[];
  deadlines: ItrDeadlines | null;
  steps: string[];
  calculationSavedAt: string;
}

export const ITR_SOURCE_LABELS: Record<ItrFieldSource, string> = {
  calculation: 'Your calculation',
  form16: 'Form 16',
  form26as: 'Form 26AS',
  ais: 'AIS',
  'capital-gains': 'Capital gains',
  profile: 'Profile',
  derived: 'Computed',
  manual: 'Enter manually',
};

export const ITR_DECLARATION_QUESTIONS: Array<{ key: keyof ItrDeclarations; label: string; hint: string }> = [
  { key: 'multipleHouseProperties', label: 'I own more than one house property', hint: 'Self-occupied and let-out both count.' },
  { key: 'foreignAssetsOrIncome', label: 'I have foreign assets or foreign income', hint: 'Bank accounts, shares, property abroad, or income earned abroad.' },
  { key: 'companyDirector', label: 'I am a director in a company', hint: 'Any company, listed or unlisted.' },
  { key: 'unlistedEquityShares', label: 'I hold unlisted equity shares', hint: 'Including ESOPs of startups not listed on an exchange.' },
  { key: 'broughtForwardLosses', label: 'I have losses to bring forward from earlier years', hint: 'Capital loss, business loss or house property loss carried forward.' },
];

export const DEFAULT_ITR_DECLARATIONS: ItrDeclarations = {
  multipleHouseProperties: false,
  foreignAssetsOrIncome: false,
  companyDirector: false,
  unlistedEquityShares: false,
  broughtForwardLosses: false,
};

export const INCOME_TAX_PORTAL_URL = 'https://www.incometax.gov.in/iec/foportal/';
