import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { KpiCardComponent } from '../../../shared/components/kpi-card/kpi-card.component';
import { DataTableComponent, DataTableColumn } from '../../../shared/components/data-table/data-table.component';
import { ConfirmDialogService } from '../../../shared/components/confirm-dialog/confirm-dialog.service';
import { ToastService } from '../../../core/services/toast.service';
import { FdPortfolioService } from '../fd-portfolio.service';
import { FdPortfolioEntry, FdPortfolioSummary } from '../fd.model';
import { FdPortfolioFormComponent } from '../fd-portfolio-form/fd-portfolio-form.component';
import { FdRenewalDialogComponent } from '../fd-renewal-dialog/fd-renewal-dialog.component';
import { formatCurrency } from '../../../shared/utils/currency.util';
import { formatDate } from '../../../shared/utils/date.util';
import { FamilyMember } from '../../family-members/family-members.model';
import { FamilyMembersService } from '../../family-members/family-members.service';

function currency(value: number): string {
  return formatCurrency(value, { maximumFractionDigits: 0 });
}

@Component({
  selector: 'app-fd-portfolio-list',
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatFormFieldModule,
    MatSelectModule,
    RouterLink,
    PageHeaderComponent,
    KpiCardComponent,
    DataTableComponent,
  ],
  templateUrl: './fd-portfolio-list.component.html',
  styleUrl: './fd-portfolio-list.component.scss',
})
export class FdPortfolioListComponent implements OnInit {
  private readonly portfolioService = inject(FdPortfolioService);
  private readonly dialog = inject(MatDialog);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly familyMembersService = inject(FamilyMembersService);

  readonly loading = signal(true);
  /** The FD rate-comparison page is not part of the Android app. */
  readonly isNative = Capacitor.isNativePlatform();
  readonly entries = signal<FdPortfolioEntry[]>([]);
  readonly summary = signal<FdPortfolioSummary | null>(null);
  readonly summaryLoading = signal(true);
  readonly familyMembers = signal<FamilyMember[]>([]);
  readonly selectedFamilyMemberId = signal('');

  readonly columns: DataTableColumn<FdPortfolioEntry>[] = [
    { key: 'bankName', header: 'Bank', sortable: true },
    { key: 'amount', header: 'Amount', sortable: true, cell: (row) => currency(row.amount) },
    { key: 'interestRate', header: 'Rate', sortable: true, cell: (row) => `${row.interestRate}%` },
    { key: 'maturityDate', header: 'Maturity Date', sortable: true, cell: (row) => formatDate(row.maturityDate) },
    { key: 'maturityAmount', header: 'Maturity Amount', sortable: true, cell: (row) => currency(row.maturityAmount) },
    { key: 'status', header: 'Status' },
    { key: 'familyMemberName', header: 'Member', cell: (row) => row.familyMemberName ?? '-' },
  ];

  ngOnInit(): void {
    this.load();
    this.loadSummary();
    this.familyMembersService.list().subscribe((members) => this.familyMembers.set(members));
  }

  load(): void {
    this.loading.set(true);
    this.portfolioService.list(this.selectedFamilyMemberId() || undefined).subscribe({
      next: (entries) => {
        this.entries.set(entries);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  onFamilyMemberFilterChange(): void {
    this.load();
  }

  loadSummary(): void {
    this.summaryLoading.set(true);
    this.portfolioService.getSummary().subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.summaryLoading.set(false);
      },
      error: () => this.summaryLoading.set(false),
    });
  }

  openCreateDialog(): void {
    const ref = this.dialog.open(FdPortfolioFormComponent, { width: '520px', data: {} });
    ref.afterClosed().subscribe((result) => {
      if (result) {
        this.toast.success('FD added to your portfolio.');
        this.load();
        this.loadSummary();
      }
    });
  }

  openEditDialog(entry: FdPortfolioEntry): void {
    const ref = this.dialog.open(FdPortfolioFormComponent, { width: '520px', data: { entry } });
    ref.afterClosed().subscribe((result) => {
      if (result) {
        this.toast.success('FD entry updated.');
        this.load();
        this.loadSummary();
      }
    });
  }

  deleteEntry(entry: FdPortfolioEntry): void {
    this.confirmDialog
      .open({
        title: 'Delete FD entry',
        message: `Remove the ${entry.bankName} FD from your portfolio? This cannot be undone.`,
        confirmLabel: 'Delete',
        danger: true,
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.portfolioService.remove(entry.id).subscribe(() => {
          this.toast.success('FD entry deleted.');
          this.load();
          this.loadSummary();
        });
      });
  }

  currency(value: number): string {
    return currency(value);
  }

  fdDate(value: string): string {
    return formatDate(value);
  }

  fdStatus(value: FdPortfolioEntry['status']): string {
    return value.replaceAll('_', ' ');
  }

  /** Standard 1% early-closure penalty — matches most Indian banks' default policy. */
  withdrawEarly(entry: FdPortfolioEntry): void {
    this.confirmDialog
      .open({
        title: 'Withdraw FD prematurely',
        message: `Close the ${entry.bankName} FD today with a 1% early-closure interest penalty? The exact payout will be shown after you confirm.`,
        confirmLabel: 'Withdraw now',
        danger: true,
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.portfolioService.prematureWithdraw(entry.id, { penaltyRatePercent: 1 }).subscribe({
          next: (result) => {
            this.toast.success(
              `FD closed. Payout: ${currency(result.payoutAmount)} at ${result.effectiveRatePercent}% (${currency(result.interestForfeited)} interest forfeited to the penalty).`
            );
            this.load();
            this.loadSummary();
          },
          error: () => undefined, // the global error interceptor shows the failure toast
        });
      });
  }

  renewEntry(entry: FdPortfolioEntry): void {
    const ref = this.dialog.open(FdRenewalDialogComponent, { width: '480px', data: { entry } });
    ref.afterClosed().subscribe((result) => {
      if (!result) return;
      this.toast.success(`FD renewed as a new ${result.renewed.bankName} FD.`);
      this.load();
      this.loadSummary();
    });
  }
}
