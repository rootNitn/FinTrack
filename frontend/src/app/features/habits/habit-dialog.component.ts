import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { Habit, HabitsService, localHabitDate } from './habits.service';

@Component({
  selector: 'app-habit-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ habit ? 'Edit habit' : 'Add daily habit' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()">
      <mat-dialog-content class="!grid gap-3 !pt-3">
        <mat-form-field appearance="outline" class="w-full">
          <mat-label>Habit name</mat-label><input matInput formControlName="name" maxlength="100" placeholder="e.g. Water">
          <mat-error>Enter a habit name</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline" class="w-full">
          <mat-label>Daily target (optional)</mat-label><input matInput formControlName="target" maxlength="150" placeholder="e.g. 2 L or 10:30 PM">
        </mat-form-field>
        @if (!habit) {
          <mat-form-field appearance="outline" class="w-full">
            <mat-label>Start date</mat-label><input matInput type="date" formControlName="startDate">
            <mat-error>Enter a valid start date</mat-error>
          </mat-form-field>
        }
        @if (error()) { <p role="alert" class="text-sm text-red-600">{{ error() }}</p> }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" [disabled]="saving()" (click)="ref.close()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">{{ saving() ? 'Saving...' : 'Save' }}</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class HabitDialogComponent {
  readonly ref = inject(MatDialogRef<HabitDialogComponent>);
  readonly habit = inject<{ habit?: Habit }>(MAT_DIALOG_DATA).habit;
  private readonly service = inject(HabitsService);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly form = inject(FormBuilder).nonNullable.group({
    name: [this.habit?.name ?? '', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    target: [this.habit?.target ?? '', Validators.maxLength(150)],
    startDate: [this.habit?.startDate ?? localHabitDate(), [Validators.required, Validators.pattern(/^\d{4}-\d{2}-\d{2}$/)]],
  });

  save(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const values = this.form.getRawValue();
    const input = { ...values, name: values.name.trim(), target: values.target.trim() };
    this.saving.set(true);
    this.error.set('');
    this.ref.disableClose = true;
    const request = this.habit ? this.service.update(this.habit.id, { name: input.name, target: input.target }) : this.service.create(input);
    request.subscribe({
      next: () => this.ref.close(true),
      error: () => {
        this.saving.set(false);
        this.ref.disableClose = false;
        this.error.set('Could not save this habit. Check the fields and try again.');
      },
    });
  }
}