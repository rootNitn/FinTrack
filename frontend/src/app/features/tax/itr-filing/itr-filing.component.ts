import { DatePipe, DecimalPipe, NgClass } from '@angular/common';
import { Component, Injector, OnInit, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatStepperModule } from '@angular/material/stepper';
import { catchError, forkJoin, of } from 'rxjs';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { ToastService } from '../../../core/services/toast.service';
import { formatCurrency } from '../../../shared/utils/currency.util';
import { TaxService } from '../tax.service';
import { TaxComparisonResult, TaxFinancialYearSummary, TaxRegime, RegimeResult } from '../tax.model';
import { TaxImportService } from '../tax-imports/tax-import.service';
import { TaxImportPasswordDialogComponent } from '../tax-imports/tax-import-password-dialog.component';
import { TAX_IMPORT_DOCUMENT_ACCEPT, TAX_IMPORT_TYPE_LABELS, TaxImportType } from '../tax-imports/tax-import.model';
import { ItrDetailsStepComponent } from './itr-details-step.component';
import { ItrFormBannerComponent } from './itr-form-banner.component';
import { ItrPackViewComponent } from './itr-pack-view.component';
import { ItrFilingService } from './itr-filing.service';
import {
  DEFAULT_ITR_DECLARATIONS,
  ITR_DECLARATION_QUESTIONS,
  ItrDraft,
  ItrDraftRequest,
  ItrPrefill,
} from './itr-filing.model';
import { createTaxInputsForm, toTaxCalculationInput } from './tax-inputs-form';

interface DocumentCard {
  type: TaxImportType;
  title: string;
  description: string;
  recommended: boolean;
}

const DOCUMENT_CARDS: DocumentCard[] = [
  {
    type: 'ais',
    title: 'Annual Information Statement (AIS)',
    description: 'Download it from the Income Tax portal. It lists your salary, interest, dividends and share sales as the department sees them.',
    recommended: true,
  },
  {
    type: 'form16',
    title: 'Form 16',
    description: 'From your employer — gives exact salary, employer TAN and tax already deducted.',
    recommended: false,
  },
  {
    type: 'form26as',
    title: 'Form 26AS',
    description: 'Your tax credit statement — confirms TDS and advance tax paid.',
    recommended: false,
  },
  {
    type: 'salary-slip',
    title: 'Salary slip',
    description: 'Splits your salary into basic, HRA and allowances (needed for the HRA exemption).',
    recommended: false,
  },
];

const STEP = { documents: 0, details: 1, regime: 2, form: 3, review: 4 } as const;

@Component({
  selector: 'app-itr-filing',
  imports: [
    DatePipe,
    DecimalPipe,
    NgClass,
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatStepperModule,
    PageHeaderComponent,
    ItrDetailsStepComponent,
    ItrFormBannerComponent,
    ItrPackViewComponent,
  ],
  templateUrl: './itr-filing.component.html',
  // On phones the vertical stepper's built-in left indent leaves too little width for tables and
  // schedules, so the content is allowed to use the full width there.
  styles: `
    @media (max-width: 639px) {
      :host ::ng-deep .mat-vertical-content-container {
        margin-left: 0;
      }
      :host ::ng-deep .mat-stepper-vertical-line::before {
        display: none;
      }
      :host ::ng-deep .mat-vertical-content {
        padding: 0 4px 16px;
      }
    }
  `,
})
export class ItrFilingComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly taxService = inject(TaxService);
  private readonly importService = inject(TaxImportService);
  private readonly itrService = inject(ItrFilingService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);

  readonly documentCards = DOCUMENT_CARDS;
  readonly importLabels = TAX_IMPORT_TYPE_LABELS;
  readonly importAccept = TAX_IMPORT_DOCUMENT_ACCEPT;
  readonly questions = ITR_DECLARATION_QUESTIONS;

  readonly financialYears = signal<TaxFinancialYearSummary[]>([]);
  readonly financialYearCode = this.fb.nonNullable.control('', Validators.required);
  readonly detailsForm = createTaxInputsForm(this.fb);
  readonly declarationsForm = this.fb.nonNullable.group({ ...DEFAULT_ITR_DECLARATIONS });

  readonly stepIndex = signal<number>(STEP.documents);

  // Step 1 — documents
  readonly uploading = signal<Partial<Record<TaxImportType, boolean>>>({});
  readonly uploadedCount = signal<Partial<Record<TaxImportType, number>>>({});
  readonly loadingPrefill = signal(false);
  readonly prefill = signal<ItrPrefill | null>(null);

  // Step 2 — details
  readonly loadedFromSavedAt = signal<string | null>(null);
  readonly comparing = signal(false);

  // Step 3 — regime
  readonly comparison = signal<TaxComparisonResult | null>(null);
  readonly regime = signal<TaxRegime | null>(null);
  readonly savedRegime = signal<TaxRegime | null>(null);
  readonly saving = signal(false);

  // Step 4 / 5 — form + review
  readonly findingForm = signal(false);
  readonly draft = signal<ItrDraft | null>(null);
  readonly draftRequest = signal<ItrDraftRequest | null>(null);

  readonly notes = computed(() => (this.loadedFromSavedAt() ? [] : (this.prefill()?.notes ?? [])));
  readonly hasAnyDocument = computed(() => Object.values(this.uploadedCount()).some((count) => (count ?? 0) > 0));

  readonly regimeOptions = computed(() => {
    const c = this.comparison();
    if (!c) return [];
    const options: Array<{ regime: TaxRegime; label: string; result: RegimeResult; blurb: string }> = [
      { regime: 'NEW', label: 'New regime', result: c.new, blurb: 'Lower slab rates, almost no deductions. The default.' },
      { regime: 'OLD', label: 'Old regime', result: c.old, blurb: 'Higher slab rates, but HRA, 80C, 80D and other deductions apply.' },
    ];
    return options;
  });

  ngOnInit(): void {
    this.taxService.listFinancialYears().subscribe({
      next: (years) => {
        this.financialYears.set(years);
        const defaultYear = years.find((y) => y.isDefault) ?? years[0];
        if (defaultYear) {
          this.financialYearCode.setValue(defaultYear.code, { emitEvent: false });
          this.loadDocumentCounts();
        }
      },
    });

    this.financialYearCode.valueChanges.subscribe(() => {
      this.resetFlow();
      this.loadDocumentCounts();
    });
    // Anything downstream of the details was computed from the old answers, so it is discarded.
    this.detailsForm.valueChanges.subscribe(() => this.invalidateFrom('comparison'));
    this.declarationsForm.valueChanges.subscribe(() => this.invalidateFrom('draft'));
  }

  // ---------------------------------------------------------------- step 1: documents

  loadDocumentCounts(): void {
    const fy = this.financialYearCode.value;
    if (!fy) return;
    const types: TaxImportType[] = this.documentCards.map((card) => card.type);
    forkJoin(types.map((type) => this.importService.list(type, fy).pipe(catchError(() => of([]))))).subscribe((lists) => {
      this.uploadedCount.set(Object.fromEntries(types.map((type, i) => [type, lists[i].length])));
    });
  }

  uploadDocument(type: TaxImportType, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const fy = this.financialYearCode.value;
    if (!file || !fy) return;
    this.uploading.update((s) => ({ ...s, [type]: true }));
    this.importService.import(type, file, fy).subscribe({
      next: () => {
        this.uploading.update((s) => ({ ...s, [type]: false }));
        this.loadDocumentCounts();
        this.toast.success(`${this.importLabels[type]} imported successfully.`);
      },
      error: (err) => {
        this.uploading.update((s) => ({ ...s, [type]: false }));
        if (err?.status === 422 && err?.error?.errors?.code === 'PASSWORD_REQUIRED') {
          const ref = this.dialog.open(TaxImportPasswordDialogComponent, {
            width: '480px',
            data: { type, documentId: err.error.errors.documentId as string, typeLabel: this.importLabels[type] },
          });
          ref.afterClosed().subscribe((record) => {
            if (!record) return;
            this.loadDocumentCounts();
            this.toast.success(`${this.importLabels[type]} unlocked and imported successfully.`);
          });
        }
      },
    });
    input.value = '';
  }

  continueFromDocuments(): void {
    const fy = this.financialYearCode.value;
    if (!fy) return;
    this.loadingPrefill.set(true);
    this.itrService.prefill(fy).subscribe({
      next: (prefill) => {
        this.loadingPrefill.set(false);
        if (prefill.saved) {
          this.detailsForm.patchValue(prefill.saved.inputs);
          this.loadedFromSavedAt.set(prefill.saved.createdAt);
          this.pendingRegime = prefill.saved.selectedRegime;
        } else {
          this.detailsForm.patchValue(prefill.inputs);
          this.loadedFromSavedAt.set(null);
          this.pendingRegime = null;
        }
        this.prefill.set(prefill);
        this.goTo(STEP.details);
      },
      error: () => this.loadingPrefill.set(false),
    });
  }

  // ---------------------------------------------------------------- step 2: details

  /** Regime from a resumed saved calculation, applied the next time a comparison is produced. */
  private pendingRegime: TaxRegime | null = null;

  refillFromDocuments(): void {
    const prefill = this.prefill();
    if (!prefill) return;
    this.detailsForm.patchValue(prefill.inputs);
    this.loadedFromSavedAt.set(null);
    this.pendingRegime = null;
    this.toast.success('Details re-filled from your documents.');
  }

  compare(): void {
    if (this.detailsForm.invalid) {
      this.detailsForm.markAllAsTouched();
      this.toast.error('Please fix the highlighted fields first.');
      return;
    }
    this.comparing.set(true);
    this.taxService.calculate(toTaxCalculationInput(this.financialYearCode.value, this.detailsForm)).subscribe({
      next: (comparison) => {
        this.comparison.set(comparison);
        this.regime.set(this.pendingRegime ?? comparison.recommendedRegime);
        this.comparing.set(false);
        this.goTo(STEP.regime);
      },
      error: () => this.comparing.set(false),
    });
  }

  // ---------------------------------------------------------------- step 3: regime

  chooseRegime(regime: TaxRegime): void {
    if (this.regime() === regime) return;
    this.regime.set(regime);
    this.invalidateFrom('saved');
  }

  saveAndContinue(): void {
    const comparison = this.comparison();
    const regime = this.regime();
    if (!comparison || !regime) return;
    this.saving.set(true);
    this.taxService
      .save({
        financialYearCode: this.financialYearCode.value,
        label: 'Filing wizard',
        selectedRegime: regime,
        inputs: toTaxCalculationInput(this.financialYearCode.value, this.detailsForm),
        result: comparison,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.savedRegime.set(regime);
          this.goTo(STEP.form);
        },
        error: () => this.saving.set(false),
      });
  }

  // ---------------------------------------------------------------- step 4: form

  findForm(): void {
    const regime = this.savedRegime();
    if (!regime) return;
    const request: ItrDraftRequest = {
      financialYearCode: this.financialYearCode.value,
      regime,
      declarations: this.declarationsForm.getRawValue(),
    };
    this.findingForm.set(true);
    this.itrService.prepareDraft(request).subscribe({
      next: (draft) => {
        this.draftRequest.set(request);
        this.draft.set(draft);
        this.findingForm.set(false);
      },
      error: () => this.findingForm.set(false),
    });
  }

  // ---------------------------------------------------------------- helpers

  startOver(): void {
    this.resetFlow();
    this.goTo(STEP.documents);
  }

  money(value: number): string {
    return formatCurrency(value, { maximumFractionDigits: 0 });
  }

  bannerSubtitle(draft: ItrDraft): string {
    return `Assessment Year ${draft.assessmentYear} · ${draft.regime === 'NEW' ? 'New' : 'Old'} tax regime`;
  }

  /** Step headers can only be reached once the previous step is complete, so changing an earlier
   * answer must clear everything computed from it. */
  private invalidateFrom(stage: 'comparison' | 'saved' | 'draft'): void {
    if (stage === 'comparison') {
      this.comparison.set(null);
      this.regime.set(null);
    }
    if (stage === 'comparison' || stage === 'saved') this.savedRegime.set(null);
    this.draft.set(null);
    this.draftRequest.set(null);
  }

  private resetFlow(): void {
    this.prefill.set(null);
    this.loadedFromSavedAt.set(null);
    this.pendingRegime = null;
    this.detailsForm.reset();
    this.declarationsForm.reset(DEFAULT_ITR_DECLARATIONS);
    this.invalidateFrom('comparison');
  }

  /** Moves the (linear) stepper once the next render has applied the updated `completed` flags —
   * the stepper validates `selectedIndex` before its child steps receive their new inputs, so
   * changing it in the same render would be refused. */
  private goTo(index: number): void {
    afterNextRender(() => this.stepIndex.set(index), { injector: this.injector });
  }
}
