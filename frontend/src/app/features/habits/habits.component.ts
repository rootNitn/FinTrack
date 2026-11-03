import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';
import { Habit, HabitsService, localHabitDate } from './habits.service';
import { HabitDialogComponent } from './habit-dialog.component';

@Component({
  selector: 'app-habits',
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule, PageHeaderComponent],
  templateUrl: './habits.component.html',
  styleUrl: './habits.component.scss',
})
export class HabitsComponent {
  private readonly service = inject(HabitsService);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private requestVersion = 0;
  readonly today = localHabitDate();
  readonly month = signal(this.today.slice(0, 7));
  readonly habits = signal<Habit[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly saving = signal(new Set<string>());
  readonly deleting = signal(false);
  readonly busy = computed(() => this.saving().size > 0 || this.deleting());
  readonly days = computed(() => {
    const [year, month] = this.month().split('-').map(Number);
    const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return Array.from({ length: count }, (_, index) => {
      const date = `${this.month()}-${String(index + 1).padStart(2, '0')}`;
      const day = new Date(`${date}T12:00:00.000Z`);
      return {
        date, number: index + 1,
        weekday: day.toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' }),
        label: day.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
        weekend: day.getUTCDay() === 0 || day.getUTCDay() === 6,
      };
    });
  });
  readonly monthLabel = computed(() => new Date(`${this.month()}-01T12:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }));
  readonly completedCount = computed(() => this.habits().reduce((sum, habit) => sum + habit.completedDates.filter((date) => date <= this.today).length, 0));
  readonly availableCount = computed(() => this.habits().reduce((sum, habit) => sum + this.eligibleDays(habit), 0));
  readonly completionPercent = computed(() => this.availableCount() ? Math.round(this.completedCount() / this.availableCount() * 100) : null);

  constructor() { this.load(); }

  eligibleDays(habit: Habit): number {
    return this.days().filter((day) => day.date >= habit.startDate && day.date <= this.today).length;
  }

  load(): void {
    const version = ++this.requestVersion;
    this.loading.set(true);
    this.failed.set(false);
    this.service.list(this.month()).subscribe({
      next: (habits) => {
        if (version !== this.requestVersion) return;
        this.habits.set(habits);
        this.loading.set(false);
      },
      error: () => {
        if (version !== this.requestVersion) return;
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }

  selectMonth(month: string): void {
    if (this.busy() || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month === this.month()) return;
    this.month.set(month);
    this.load();
  }

  moveMonth(offset: number): void {
    const date = new Date(`${this.month()}-01T12:00:00.000Z`);
    date.setUTCMonth(date.getUTCMonth() + offset);
    this.selectMonth(date.toISOString().slice(0, 7));
  }

  open(habit?: Habit): void {
    this.dialog.open(HabitDialogComponent, { width: '460px', maxWidth: '95vw', data: { habit } }).afterClosed().subscribe((saved) => {
      if (saved) { this.toast.success(habit ? 'Habit updated.' : 'Habit added.'); this.load(); }
    });
  }

  toggle(habit: Habit, date: string): void {
    const key = `${habit.id}:${date}`;
    if (date > this.today || date < habit.startDate || this.saving().has(key) || this.deleting()) return;
    const completed = !habit.completedDates.includes(date);
    this.saving.update((keys) => new Set(keys).add(key));
    this.service.setCompletion(habit.id, date, completed).subscribe({
      next: () => {
        this.habits.update((habits) => habits.map((entry) => entry.id === habit.id ? {
          ...entry,
          completedDates: completed ? [...new Set([...entry.completedDates, date])] : entry.completedDates.filter((value) => value !== date),
        } : entry));
        this.finishSaving(key);
      },
      error: () => { this.finishSaving(key); this.toast.error('Could not save the checkmark. Please try again.'); },
    });
  }

  private finishSaving(key: string): void {
    this.saving.update((keys) => { const next = new Set(keys); next.delete(key); return next; });
  }

  remove(habit: Habit): void {
    this.confirm.open({ title: 'Delete habit', message: `Delete "${habit.name}" and all its checkmarks?`, confirmLabel: 'Delete', danger: true }).subscribe((confirmed) => {
      if (!confirmed || this.busy()) return;
      this.deleting.set(true);
      this.service.remove(habit.id).subscribe({
        next: () => { this.deleting.set(false); this.toast.success('Habit deleted.'); this.load(); },
        error: () => { this.deleting.set(false); this.toast.error('Could not delete the habit.'); },
      });
    });
  }
}