import { NgClass } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { KpiCardComponent } from '../../../shared/components/kpi-card/kpi-card.component';
import { ToastService } from '../../../core/services/toast.service';
import { downloadBlob } from '../../../shared/utils/file-download.util';
import { formatCurrency, formatNumber } from '../../../shared/utils/currency.util';
import { ItrFilingService } from './itr-filing.service';
import {
  INCOME_TAX_PORTAL_URL,
  ITR_FORM_NAMES,
  ITR_SOURCE_LABELS,
  ItrChecklistItem,
  ItrDraft,
  ItrDraftRequest,
  ItrField,
} from './itr-filing.model';

/** The "Review & file" step: totals, deadline, checklist, every schedule with one-tap copy,
 * Excel / PDF downloads and the hand-off to the Income Tax portal. */
@Component({
  selector: 'app-itr-pack-view',
  imports: [NgClass, RouterLink, MatButtonModule, MatExpansionModule, MatIconModule, MatTooltipModule, KpiCardComponent],
  templateUrl: './itr-pack-view.component.html',
})
export class ItrPackViewComponent {
  private readonly itrService = inject(ItrFilingService);
  private readonly toast = inject(ToastService);

  readonly draft = input.required<ItrDraft>();
  /** The request the draft was built from — re-sent for the Excel / PDF downloads. */
  readonly request = input.required<ItrDraftRequest>();

  readonly sourceLabels = ITR_SOURCE_LABELS;
  readonly portalUrl = INCOME_TAX_PORTAL_URL;
  readonly exportingExcel = signal(false);
  readonly exportingPdf = signal(false);

  readonly formName = computed(() => ITR_FORM_NAMES[this.draft().recommendation.form]);

  /** Items that need attention come first; the stable sort keeps the backend's order within a group. */
  readonly checklist = computed(() => {
    const rank: Record<ItrChecklistItem['status'], number> = { action: 0, warning: 1, ok: 2 };
    return [...this.draft().checklist].sort((a, b) => rank[a.status] - rank[b.status]);
  });

  exportExcel(): void {
    this.exportingExcel.set(true);
    this.itrService.exportExcel(this.request()).subscribe({
      next: (blob) => {
        downloadBlob(blob, `itr-data-${this.request().financialYearCode}.xlsx`);
        this.exportingExcel.set(false);
      },
      error: () => {
        this.exportingExcel.set(false);
        this.toast.error('Failed to export Excel');
      },
    });
  }

  exportPdf(): void {
    this.exportingPdf.set(true);
    this.itrService.exportPdf(this.request()).subscribe({
      next: (blob) => {
        downloadBlob(blob, `itr-data-${this.request().financialYearCode}.pdf`);
        this.exportingPdf.set(false);
      },
      error: () => {
        this.exportingPdf.set(false);
        this.toast.error('Failed to export PDF');
      },
    });
  }

  copy(field: ItrField): void {
    const text = typeof field.value === 'number' ? String(Math.round(field.value * 100) / 100) : field.value;
    navigator.clipboard.writeText(text).then(
      () => this.toast.success(`Copied "${field.label}"`),
      () => this.toast.error('Copy is not available in this browser.')
    );
  }

  display(value: number | string): string {
    return typeof value === 'number' ? formatCurrency(value, { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : value;
  }

  cellText(cell: string | number): string {
    return typeof cell === 'number' ? formatNumber(cell, { maximumFractionDigits: 2 }) : cell;
  }

  money(value: number): string {
    return formatCurrency(value, { maximumFractionDigits: 0 });
  }

  checklistIcon(item: ItrChecklistItem): string {
    if (item.status === 'ok') return 'check_circle';
    return item.status === 'warning' ? 'warning' : 'priority_high';
  }
}
