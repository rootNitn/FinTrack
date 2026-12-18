import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ApiBaseService } from '../../../core/services/api-base.service';

type JobGroup = 'quotes' | 'news' | 'reminders' | 'all';

interface JobStatus {
  id: string;
  label: string;
  result: 'SUCCESS' | 'PARTIAL' | 'FAILED' | null;
  lastCompletedAt: string | null;
  lastSuccessAt: string | null;
  overdue: boolean;
}

@Component({
  selector: 'app-background-status',
  imports: [DatePipe, MatButtonModule],
  template: `
    @if (group() === 'quotes' || group() === 'news') {
      @let job = jobs()[0];
      <p class="mb-2 text-sm" role="status">
        @if (failed()) {
          Refresh status unavailable
        } @else if (job) {
          <span [class.text-loss]="needsAttention(job)">{{ status(job) }}</span>
          @if (job.lastSuccessAt) {
            · Last successful refresh {{ job.lastSuccessAt | date:'medium' }}
          }
          @if (job.lastCompletedAt && job.result !== 'SUCCESS') {
            · Last attempt {{ job.lastCompletedAt | date:'medium' }}
          }
        }
      </p>
    } @else {
      <details class="glass-card mb-4 p-3" [open]="group() === 'all'">
        <summary class="cursor-pointer rounded font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
          {{ group() === 'reminders' ? 'Reminder checks' : 'Background jobs' }}
          @if (attentionCount()) {
            <span class="ml-2 text-sm text-loss">{{ attentionCount() }} {{ attentionCount() === 1 ? 'needs' : 'need' }} attention</span>
          }
        </summary>
        <div class="mt-2 flex items-center justify-between gap-2">
          <p class="text-sm" role="status">
            @if (loading()) { Checking job status… }
            @else if (failed()) { Job status unavailable }
          </p>
          <button mat-button type="button" (click)="load()" [disabled]="loading()">Refresh status</button>
        </div>
        <ul class="divide-y divide-black/10 dark:divide-white/10">
          @for (job of jobs(); track job.id) {
            <li class="grid gap-1 py-2 text-sm sm:grid-cols-[1fr_2fr]">
              <span class="font-medium">{{ job.label }}</span>
              <div>
                <p [class.text-loss]="needsAttention(job)">{{ status(job) }}</p>
                <p>Last successful run {{ (job.lastSuccessAt | date:'medium') ?? '· None recorded' }}</p>
                @if (job.lastCompletedAt && job.result !== 'SUCCESS') {
                  <p>Last attempt {{ job.lastCompletedAt | date:'medium' }}</p>
                }
              </div>
            </li>
          }
        </ul>
      </details>
    }
  `,
})
export class BackgroundStatusComponent {
  private readonly api = inject(ApiBaseService);
  private readonly destroyRef = inject(DestroyRef);
  readonly group = input.required<JobGroup>();
  readonly refreshing = input(false);
  readonly jobs = signal<JobStatus[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly attentionCount = computed(() => this.jobs().filter(this.needsAttention).length);

  constructor() {
    effect(() => {
      if (!this.refreshing()) this.load();
    });
  }

  load(): void {
    const group = this.group();
    this.loading.set(true);
    this.failed.set(false);
    const path = group === 'all' ? '/admin/background-jobs' : '/background-status/' + group;
    this.api.get<JobStatus[]>(path).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (jobs) => {
        this.jobs.set(jobs);
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }

  needsAttention(job: JobStatus): boolean {
    return job.overdue || job.result === 'PARTIAL' || job.result === 'FAILED';
  }

  status(job: JobStatus): string {
    if (job.result === 'FAILED') return 'Latest attempt failed';
    if (job.result === 'PARTIAL') return 'Latest attempt partially succeeded';
    if (job.overdue) return 'Next expected run is overdue';
    return job.result ? 'Latest run succeeded' : 'No run recorded yet';
  }
}
