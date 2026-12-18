import { Component, input } from '@angular/core';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { ItrFormRecommendation } from './itr-filing.model';

@Component({
  selector: 'app-itr-form-banner',
  imports: [MatExpansionModule, MatIconModule],
  template: `
    <div class="glass-card p-4 bg-green-500/10" role="status">
      <div class="flex items-start gap-3">
        <mat-icon class="!h-8 !w-8 !text-3xl shrink-0">verified</mat-icon>
        <div class="flex-1">
          <h2 class="text-lg font-semibold">{{ recommendation().title }}</h2>
          <p class="text-xs text-black/60 dark:text-white/60 mb-2">{{ subtitle() }}</p>
          <ul class="text-sm list-disc pl-4">
            @for (reason of recommendation().reasons; track $index) {
              <li>{{ reason }}</li>
            }
          </ul>
        </div>
      </div>
      @if (recommendation().checks.length > 0) {
        <mat-expansion-panel class="!mt-3">
          <mat-expansion-panel-header>
            <mat-panel-title>Why this form? — eligibility checks</mat-panel-title>
          </mat-expansion-panel-header>
          <p class="text-xs text-black/60 dark:text-white/60 mb-2">
            A cross means the condition rules out the simpler ITR-1 / ITR-4 forms.
          </p>
          <ul class="flex flex-col gap-1 text-sm">
            @for (check of recommendation().checks; track check.code) {
              <li class="flex items-start gap-2">
                <mat-icon class="shrink-0" [class]="check.passed ? 'text-profit' : 'text-loss'">{{ check.passed ? 'check_circle' : 'cancel' }}</mat-icon>
                <span>
                  {{ check.label }}
                  @if (!check.passed) {
                    <span class="block text-xs text-black/60 dark:text-white/60">{{ check.detail }}</span>
                  }
                </span>
              </li>
            }
          </ul>
        </mat-expansion-panel>
      }
    </div>
  `,
})
export class ItrFormBannerComponent {
  readonly recommendation = input.required<ItrFormRecommendation>();
  readonly subtitle = input('');
}
