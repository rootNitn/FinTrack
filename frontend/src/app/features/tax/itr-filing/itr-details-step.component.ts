import { Component, input, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatExpansionModule, MatAccordion } from '@angular/material/expansion';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS, MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { formatCurrency } from '../../../shared/utils/currency.util';
import { INDIAN_STATES } from '../tax.model';
import { PRESUMPTIVE_SCHEMES, TAX_INPUT_GROUPS, TaxInputGroup, TaxInputsForm } from './tax-inputs-form';

@Component({
  selector: 'app-itr-details-step',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './itr-details-step.component.html',
  // Many fields carry a (possibly wrapping) hint; dynamic sizing stops it overlapping the next row.
  providers: [{ provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline', subscriptSizing: 'dynamic' } }],
})
export class ItrDetailsStepComponent {
  readonly form = input.required<TaxInputsForm>();
  /** Business / professional receipts seen in AIS — offered as a starting point for turnover. */
  readonly businessReceipts = input(0);

  readonly accordion = viewChild(MatAccordion);

  readonly groups = TAX_INPUT_GROUPS;
  readonly states = INDIAN_STATES;
  readonly schemes = PRESUMPTIVE_SCHEMES;

  readonly turnover = new FormControl(0, { nonNullable: true });
  readonly scheme = new FormControl(PRESUMPTIVE_SCHEMES[0].value, { nonNullable: true });

  /** Plain method (not a signal) because the inputs are reactive-form controls. */
  presumptivePreview(): number {
    return Math.round(((this.turnover.value || 0) * this.scheme.value) / 100);
  }

  groupOf(group: TaxInputGroup): FormGroup {
    return this.form().controls[group.key];
  }

  /** Sum of the amount fields in a group — shown in the panel header so collapsed groups still
   * tell the user whether anything was filled in. */
  total(group: TaxInputGroup): string {
    const values = this.groupOf(group).getRawValue() as Record<string, unknown>;
    const sum = group.fields.reduce((acc, f) => acc + (Number(values[f.key]) || 0), 0);
    return sum > 0 ? formatCurrency(sum, { maximumFractionDigits: 0 }) : 'Nothing entered';
  }

  money(value: number): string {
    return formatCurrency(value, { maximumFractionDigits: 0 });
  }

  useReceiptsAsTurnover(): void {
    this.turnover.setValue(this.businessReceipts());
  }

  applyPresumptive(): void {
    this.form().controls.businessIncome.controls.presumptiveIncome.setValue(this.presumptivePreview());
    this.form().controls.businessIncome.markAsDirty();
  }
}
