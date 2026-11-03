import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency } from '../../shared/utils/currency.util';
import { MoneyRecord, MoneyRepayment, MoneyTrackerService } from './money-tracker.service';
import { MoneyRecordDialogComponent } from './money-record-dialog.component';

@Component({
  selector: 'app-money-tracker',
  host: { class: 'block pb-24' },
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatTooltipModule, PageHeaderComponent],
  templateUrl: './money-tracker.component.html',
})
export class MoneyTrackerComponent {
  private readonly service = inject(MoneyTrackerService);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  readonly money = formatCurrency;
  readonly records = signal<MoneyRecord[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly busy = signal(false);
  readonly search = signal('');
  readonly direction = signal('ALL');
  readonly status = signal('OPEN');
  readonly expanded = signal<string | null>(null);
  readonly toReceive = computed(() => this.total('LENT'));
  readonly toRepay = computed(() => this.total('BORROWED'));
  readonly visible = computed(() => this.records().filter((record) =>
    (this.direction() === 'ALL' || record.direction === this.direction()) &&
    (this.status() === 'ALL' || (this.status() === 'SETTLED' ? record.remaining === 0 : this.status() === 'OVERDUE' ? this.overdue(record) : record.remaining > 0)) &&
    `${record.personName} ${record.notes ?? ''}`.toLowerCase().includes(this.search().trim().toLowerCase())
  ));

  constructor() { this.load(); }

  private total(direction: string): number {
    return this.records().filter((record) => record.direction === direction).reduce((sum, record) => sum + record.remaining, 0);
  }

  overdue(record: MoneyRecord): boolean {
    return record.remaining > 0 && !!record.dueDate && record.dueDate.slice(0, 10) < new Date().toLocaleDateString('en-CA');
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service.list().subscribe({
      next: (records) => { this.records.set(records); this.loading.set(false); },
      error: () => { this.failed.set(true); this.loading.set(false); },
    });
  }

  open(record?: MoneyRecord): void {
    this.dialog.open(MoneyRecordDialogComponent, { width: '480px', maxWidth: '95vw', data: { record } }).afterClosed().subscribe((saved) => {
      if (saved) { this.toast.success(record ? 'Repayment recorded.' : 'Money record added.'); this.load(); }
    });
  }

  remove(record: MoneyRecord, payment?: MoneyRepayment): void {
    this.confirm.open({
      title: payment ? 'Undo repayment' : 'Delete money record',
      message: payment ? `Remove this ${this.money(payment.amount)} repayment and restore the outstanding balance?` : `Delete the record for ${record.personName} and all its repayment history?`,
      confirmLabel: payment ? 'Undo repayment' : 'Delete', danger: true,
    }).subscribe((confirmed) => {
      if (!confirmed || this.busy()) return;
      this.busy.set(true);
      const request = payment ? this.service.undo(record.id, payment.id) : this.service.remove(record.id);
      request.subscribe({
        next: () => { this.busy.set(false); this.toast.success(payment ? 'Repayment undone.' : 'Record deleted.'); this.load(); },
        error: () => { this.busy.set(false); this.toast.error('Could not update the record. Please try again.'); },
      });
    });
  }
}