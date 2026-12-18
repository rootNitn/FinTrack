import { Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SetupStep } from './business-guidance.util';

/** The "Get started" checklist: shows every step, and a single button for the one the owner should do next. */
@Component({
  selector: 'app-business-setup-guide',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <section class="glass-card mb-6 p-4" data-tour-target="business-guide" aria-labelledby="business-guide-title">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 id="business-guide-title" class="text-base font-semibold">{{ allDone() ? 'Your business is set up' : 'Get started in ' + steps().length + ' steps' }}</h2>
          <p class="mt-1 text-xs text-black/55 dark:text-white/55">
            {{ doneCount() }} of {{ steps().length }} done.
            {{ allDone() ? 'You can reopen this guide any time from "Setup guide".' : 'Do them in order. Each button takes you to the right place.' }}
          </p>
        </div>
        <button mat-icon-button type="button" aria-label="Hide setup guide" matTooltip="Hide setup guide" (click)="hidden.emit()"><mat-icon>close</mat-icon></button>
      </div>
      <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10" role="progressbar" aria-label="Setup progress" [attr.aria-valuenow]="percent()" aria-valuemin="0" aria-valuemax="100">
        <div class="h-full rounded-full bg-primary transition-all" [style.width.%]="percent()"></div>
      </div>
      <div class="mt-3 grid gap-1" role="list">
        @for (step of steps(); track step.id; let index = $index) {
          <div role="listitem" class="flex items-start gap-3 rounded-lg p-2" [class]="step.id === current()?.id ? 'bg-primary/5' : ''">
            @if (step.done) {
              <mat-icon class="mt-0.5 flex-none text-profit">check_circle</mat-icon>
            } @else {
              <span class="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-semibold" [class]="step.id === current()?.id ? 'bg-primary text-white' : 'bg-black/10 text-black/55 dark:bg-white/10 dark:text-white/55'">{{ index + 1 }}</span>
            }
            <div class="min-w-0 flex-1">
              <p class="m-0 text-sm" [class]="step.done ? 'text-black/45 line-through dark:text-white/45' : step.id === current()?.id ? 'font-semibold' : 'text-black/60 dark:text-white/60'">{{ step.title }}</p>
              @if (step.id === current()?.id) {
                <p class="mt-1 text-xs text-black/60 dark:text-white/60">{{ step.hint }}</p>
                <button mat-flat-button color="primary" type="button" class="mt-2" (click)="selected.emit(step)">{{ step.cta }}</button>
              }
            </div>
          </div>
        }
      </div>
    </section>
  `,
})
export class BusinessSetupGuideComponent {
  readonly steps = input.required<SetupStep[]>();
  readonly selected = output<SetupStep>();
  readonly hidden = output<void>();

  readonly doneCount = computed(() => this.steps().filter((step) => step.done).length);
  readonly allDone = computed(() => this.steps().length > 0 && this.doneCount() === this.steps().length);
  readonly percent = computed(() => (this.steps().length ? Math.round((this.doneCount() / this.steps().length) * 100) : 0));
  readonly current = computed(() => this.steps().find((step) => !step.done) ?? null);
}
