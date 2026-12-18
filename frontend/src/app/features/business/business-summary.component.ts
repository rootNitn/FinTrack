import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { SummaryLine } from './business-guidance.util';

const TONE_CLASS: Record<SummaryLine['tone'], string> = {
  good: 'text-profit',
  warn: 'text-amber-600 dark:text-amber-400',
  info: 'text-primary',
};

/** A few plain sentences about how the business is doing, for owners who do not read accounting tables. */
@Component({
  selector: 'app-business-summary',
  imports: [MatIconModule],
  template: `
    @if (lines().length) {
      <section class="glass-card mb-6 p-4" data-tour-target="business-summary" aria-label="Your business in plain words">
        <div class="mb-3 flex items-center gap-2">
          <mat-icon class="text-primary">chat_bubble_outline</mat-icon>
          <h2 class="m-0 text-sm font-semibold uppercase tracking-wide text-black/60 dark:text-white/60">In plain words</h2>
        </div>
        <div class="grid gap-2">
          @for (line of lines(); track line.text) {
            <div class="flex items-start gap-2 text-sm">
              <mat-icon class="mt-0.5 flex-none" [class]="toneClass(line.tone)">{{ line.icon }}</mat-icon>
              <p class="m-0">{{ line.text }}</p>
            </div>
          }
        </div>
      </section>
    }
  `,
})
export class BusinessSummaryComponent {
  readonly lines = input.required<SummaryLine[]>();

  toneClass(tone: SummaryLine['tone']): string {
    return TONE_CLASS[tone];
  }
}
