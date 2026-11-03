import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MoneyRecord, MoneyTrackerService } from './money-tracker.service';
import { formatCurrency } from '../../shared/utils/currency.util';

@Component({
  selector: 'app-money-record-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ record ? 'Record repayment' : 'Add lent or borrowed money' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()">
      <mat-dialog-content class="!grid gap-3 !pt-3">
        @if (record) {
          <p class="text-sm break-words">{{ record.personName }}: {{ money(record.remaining) }} {{ record.direction === 'LENT' ? 'to receive' : 'to repay' }}</p>
        } @else {
          <mat-form-field appearance="outline" class="w-full">
            <mat-label>Type</mat-label>
            <mat-select formControlName="direction">
              <mat-option value="LENT">I lent money</mat-option>
              <mat-option value="BORROWED">I borrowed money</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" class="w-full">
            <mat-label>Person's name</mat-label><input matInput formControlName="personName" maxlength="150" autocomplete="name">
            <mat-error>Enter a name</mat-error>
          </mat-form-field>
        }
        <mat-form-field appearance="outline" class="w-full">
          <mat-label>Amount</mat-label><input matInput type="number" formControlName="amount" min="0.01" step="0.01" [max]="record?.remaining ?? 999999999999.99">
          <mat-error>Enter a positive amount{{ record ? ' within the outstanding balance' : '' }} (up to 2 decimals)</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline" class="w-full">
          <mat-label>{{ record ? 'Repayment date' : 'Transaction date' }}</mat-label>
          <input matInput type="date" formControlName="date" [min]="record ? record.date.slice(0, 10) : ''">
        </mat-form-field>
        @if (!record) {
          <mat-form-field appearance="outline" class="w-full">
            <mat-label>Due date (optional)</mat-label><input matInput type="date" formControlName="dueDate" [min]="form.controls.date.value">
          </mat-form-field>
        }
        <mat-form-field appearance="outline" class="w-full">
          <mat-label>Notes (optional)</mat-label><textarea matInput formControlName="notes" rows="2" maxlength="2000"></textarea>
        </mat-form-field>
        @if (error()) { <p role="alert" class="text-sm text-red-600">{{ error() }}</p> }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" [disabled]="saving()" (click)="ref.close()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">{{ saving() ? 'Saving...' : 'Save' }}</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class MoneyRecordDialogComponent {
  readonly ref = inject(MatDialogRef<MoneyRecordDialogComponent>);
  readonly record = inject<{ record?: MoneyRecord }>(MAT_DIALOG_DATA).record;
  private readonly service = inject(MoneyTrackerService);
  private readonly builder = inject(FormBuilder);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly money = formatCurrency;
  private readonly today = new Date();
  readonly form = this.builder.nonNullable.group({
    direction: ['LENT'],
    personName: ['', this.record ? [] : [Validators.required, Validators.pattern(/\S/)]],
    amount: [null as number | null, [Validators.required, Validators.min(0.01), Validators.max(this.record?.remaining ?? 999999999999.99), Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
    date: [`${this.today.getFullYear()}-${String(this.today.getMonth() + 1).padStart(2, '0')}-${String(this.today.getDate()).padStart(2, '0')}`, Validators.required],
    dueDate: [''],
    notes: [''],
  });

  save(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    if ((this.record && value.date < this.record.date.slice(0, 10)) || (!this.record && value.dueDate && value.dueDate < value.date)) {
      this.error.set('Check the dates: repayment and due dates cannot precede the original transaction.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.ref.disableClose = true;
    const request = this.record
      ? this.service.repay(this.record.id, { amount: value.amount, date: value.date, notes: value.notes })
      : this.service.create({ ...value, personName: value.personName.trim(), dueDate: value.dueDate || null });
    request.subscribe({
      next: () => this.ref.close(true),
      error: () => {
        this.saving.set(false);
        this.ref.disableClose = false;
        this.error.set('Could not save. Check the amount and dates, then try again.');
      },
    });
  }
}