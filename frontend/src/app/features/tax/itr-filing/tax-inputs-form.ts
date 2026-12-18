import { FormBuilder, Validators } from '@angular/forms';
import {
  TaxCalculationInput,
  TaxEmploymentType,
  TaxGender,
  TaxHousePropertyType,
  TaxResidentialStatus,
} from '../tax.model';

/** Builds the typed form behind the wizard's "Confirm your details" step. It mirrors
 * `TaxCalculationInput` (minus the financial year, which the wizard holds separately) so a
 * pre-filled or saved calculation can be patched in and read back without any mapping. */
export function createTaxInputsForm(fb: FormBuilder) {
  const amount = () => fb.nonNullable.control(0, [Validators.min(0)]);
  return fb.nonNullable.group({
    personal: fb.nonNullable.group({
      age: fb.nonNullable.control(30, [Validators.required, Validators.min(0), Validators.max(120)]),
      gender: fb.nonNullable.control<TaxGender>('MALE', Validators.required),
      residentialStatus: fb.nonNullable.control<TaxResidentialStatus>('RESIDENT', Validators.required),
      employmentType: fb.nonNullable.control<TaxEmploymentType>('SALARIED', Validators.required),
      state: fb.nonNullable.control('Maharashtra', Validators.required),
    }),
    salary: fb.nonNullable.group({
      basicSalary: amount(),
      hraReceived: amount(),
      rentPaid: amount(),
      specialAllowance: amount(),
      bonus: amount(),
      commission: amount(),
      employerPf: amount(),
      employeePf: amount(),
      gratuity: amount(),
      leaveEncashment: amount(),
      otherAllowances: amount(),
      perquisites: amount(),
      professionalTax: amount(),
    }),
    houseProperty: fb.nonNullable.group({
      type: fb.nonNullable.control<TaxHousePropertyType>('NONE', Validators.required),
      rentalIncome: amount(),
      municipalTaxes: amount(),
      homeLoanInterest: amount(),
    }),
    otherIncome: fb.nonNullable.group({
      savingsInterest: amount(),
      fdInterest: amount(),
      rdInterest: amount(),
      dividendIncome: amount(),
      familyPension: amount(),
      agricultureIncome: amount(),
      otherSourcesIncome: amount(),
    }),
    businessIncome: fb.nonNullable.group({
      businessProfit: amount(),
      professionalIncome: amount(),
      presumptiveIncome: amount(),
    }),
    capitalGains: fb.nonNullable.group({
      equityStcg: amount(),
      equityLtcg: amount(),
      debtStcg: amount(),
      debtLtcg: amount(),
      propertyGain: amount(),
      goldGain: amount(),
      cryptoIncome: amount(),
    }),
    deductions: fb.nonNullable.group({
      section80C: amount(),
      section80CCD1B: amount(),
      section80DSelf: amount(),
      isSelfOrFamilySenior: fb.nonNullable.control(false),
      section80DParents: amount(),
      isParentsSenior: fb.nonNullable.control(false),
      section80E: amount(),
      section80G: amount(),
      employerNpsContribution: amount(),
      otherDeductions: amount(),
    }),
  });
}

export type TaxInputsForm = ReturnType<typeof createTaxInputsForm>;

export function toTaxCalculationInput(financialYearCode: string, form: TaxInputsForm): TaxCalculationInput {
  return { financialYearCode, ...form.getRawValue() };
}

export interface TaxInputField {
  key: string;
  label: string;
  hint?: string;
}

export interface TaxInputGroup {
  key: 'salary' | 'houseProperty' | 'otherIncome' | 'businessIncome' | 'capitalGains' | 'deductions';
  title: string;
  icon: string;
  description: string;
  fields: TaxInputField[];
}

/** Amount fields shown by the details step, grouped like the portal's income heads. */
export const TAX_INPUT_GROUPS: TaxInputGroup[] = [
  {
    key: 'salary',
    title: 'Salary',
    icon: 'work',
    description: 'Annual amounts for the whole financial year.',
    fields: [
      { key: 'basicSalary', label: 'Basic salary' },
      { key: 'hraReceived', label: 'HRA received' },
      { key: 'rentPaid', label: 'Rent paid in the year', hint: 'Needed for the HRA exemption (old regime).' },
      { key: 'specialAllowance', label: 'Special allowance' },
      { key: 'bonus', label: 'Bonus' },
      { key: 'commission', label: 'Commission' },
      { key: 'otherAllowances', label: 'Other allowances' },
      { key: 'perquisites', label: 'Perquisites' },
      { key: 'professionalTax', label: 'Professional tax' },
      { key: 'employerPf', label: 'Employer PF' },
      { key: 'employeePf', label: 'Employee PF' },
      { key: 'gratuity', label: 'Gratuity received' },
      { key: 'leaveEncashment', label: 'Leave encashment received' },
    ],
  },
  {
    key: 'houseProperty',
    title: 'House property',
    icon: 'home',
    description: 'One property. Add more in the portal if you own several.',
    fields: [
      { key: 'rentalIncome', label: 'Rent received (let-out)' },
      { key: 'municipalTaxes', label: 'Municipal taxes paid' },
      { key: 'homeLoanInterest', label: 'Home-loan interest' },
    ],
  },
  {
    key: 'otherIncome',
    title: 'Interest, dividends & other income',
    icon: 'account_balance',
    description: 'Bank and deposit interest, dividends, pension and other receipts.',
    fields: [
      { key: 'savingsInterest', label: 'Savings-account interest' },
      { key: 'fdInterest', label: 'Fixed-deposit interest' },
      { key: 'rdInterest', label: 'Recurring-deposit interest' },
      { key: 'dividendIncome', label: 'Dividend income' },
      { key: 'familyPension', label: 'Family pension' },
      { key: 'agricultureIncome', label: 'Agricultural income' },
      { key: 'otherSourcesIncome', label: 'Any other income' },
    ],
  },
  {
    key: 'businessIncome',
    title: 'Business or profession',
    icon: 'storefront',
    description: 'Leave at zero if you only have salary, rent, interest or investment income.',
    fields: [
      { key: 'presumptiveIncome', label: 'Presumptive income', hint: 'Sec 44AD / 44ADA / 44AE — files ITR-4.' },
      { key: 'businessProfit', label: 'Business profit (books)', hint: 'From books of account — files ITR-3.' },
      { key: 'professionalIncome', label: 'Professional income (books)', hint: 'From books of account — files ITR-3.' },
    ],
  },
  {
    key: 'capitalGains',
    title: 'Capital gains',
    icon: 'trending_up',
    description: 'Profit on selling shares, funds, property, gold or crypto.',
    fields: [
      { key: 'equityStcg', label: 'Equity — short-term', hint: 'Shares / equity funds' },
      { key: 'equityLtcg', label: 'Equity — long-term', hint: 'Shares / equity funds' },
      { key: 'debtStcg', label: 'Debt funds — short-term' },
      { key: 'debtLtcg', label: 'Debt funds — long-term' },
      { key: 'propertyGain', label: 'Property gain' },
      { key: 'goldGain', label: 'Gold gain' },
      { key: 'cryptoIncome', label: 'Crypto / VDA gain' },
    ],
  },
  {
    key: 'deductions',
    title: 'Deductions & investments',
    icon: 'savings',
    description: 'Mostly for the old regime — the comparison step shows whether they pay off.',
    fields: [
      { key: 'section80C', label: '80C investments', hint: 'PPF, ELSS, life insurance, EPF…' },
      { key: 'section80CCD1B', label: '80CCD(1B) — extra NPS' },
      { key: 'section80DSelf', label: '80D — health cover (self)' },
      { key: 'section80DParents', label: '80D — health cover (parents)' },
      { key: 'section80E', label: '80E — education loan interest' },
      { key: 'section80G', label: '80G — donations' },
      { key: 'employerNpsContribution', label: '80CCD(2) — employer NPS' },
      { key: 'otherDeductions', label: 'Other deductions' },
    ],
  },
];

export const PRESUMPTIVE_SCHEMES = [
  { value: 6, label: '44AD — digital receipts (6%)' },
  { value: 8, label: '44AD — cash / other receipts (8%)' },
  { value: 50, label: '44ADA — professionals (50%)' },
];
