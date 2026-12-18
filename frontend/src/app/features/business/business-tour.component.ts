import { Component, HostListener, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core/services/auth.service';

interface BusinessTourStep {
  title: string;
  description: string;
  icon: string;
  /** Matches a `data-tour-target` attribute; steps whose target is not on screen are skipped. */
  target?: string;
}

const TOUR_STEPS: BusinessTourStep[] = [
  {
    icon: 'storefront',
    title: 'Welcome to Business Finance',
    description: 'This page shows what your business earns, spends and keeps. Here is a one-minute tour. You can skip it at any time.',
  },
  {
    icon: 'add_business',
    title: 'Start with your business',
    description: 'Press New business to set up your own. Not sure yet? Try the sample shop first to see how everything fits together.',
    target: 'business-new',
  },
  {
    icon: 'science',
    title: 'Try a sample shop',
    description: 'This fills in a small demo shop with products, stock and invoices. You can remove it with one click whenever you like.',
    target: 'business-sample',
  },
  {
    icon: 'checklist',
    title: 'Follow the setup steps',
    description: 'These steps take you through setup in the right order. Each button jumps to the right place, and a step ticks itself off when it is done.',
    target: 'business-guide',
  },
  {
    icon: 'tab',
    title: 'Four areas, one job each',
    description: 'Overview is the big picture. Stock is what you buy and keep. Sales is your customers and invoices. Profit & reports shows what you earned and kept.',
    target: 'business-tabs',
  },
  {
    icon: 'tune',
    title: 'Simple or Advanced',
    description: 'Simple hides accounting tools you do not need yet. Switch to Advanced for ledgers, journal entries and approvals.',
    target: 'business-mode',
  },
  {
    icon: 'chat_bubble_outline',
    title: 'Your business in plain words',
    description: 'This card sums up your sales, profit, unpaid invoices and low stock. Whenever you see a ? icon, hover or tap it to learn what a word means.',
    target: 'business-summary',
  },
];

/** A short walkthrough of the Business Finance page. It never dims or blocks the page, so the highlighted control stays usable. */
@Component({
  selector: 'app-business-tour',
  imports: [MatButtonModule, MatIconModule],
  template: `
    @if (isOpen()) {
      <section class="business-tour" role="dialog" aria-labelledby="business-tour-title" aria-live="polite">
        <div class="flex items-start gap-3">
          <div class="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-primary/10 text-primary"><mat-icon>{{ step().icon }}</mat-icon></div>
          <div class="min-w-0 flex-1">
            <p class="m-0 text-xs font-semibold uppercase tracking-wide text-primary">Tour · {{ index() + 1 }} of {{ steps().length }}</p>
            <h2 id="business-tour-title" class="m-0 mt-1 text-base font-semibold">{{ step().title }}</h2>
            <p class="mt-1 text-sm text-black/65 dark:text-white/65">{{ step().description }}</p>
          </div>
        </div>
        <div class="mt-4 flex items-center justify-between gap-2">
          <button mat-button type="button" (click)="finish()">Skip tour</button>
          <div class="flex items-center gap-2">
            @if (index() > 0) { <button mat-button type="button" (click)="go(-1)">Back</button> }
            <button mat-flat-button color="primary" type="button" (click)="isLast() ? finish() : go(1)">{{ isLast() ? 'Done' : 'Next' }}</button>
          </div>
        </div>
      </section>
    }
  `,
  styles: [`
    .business-tour {
      position: fixed;
      right: 6rem;
      bottom: 1.25rem;
      z-index: 1002;
      width: min(26rem, calc(100vw - 8rem));
      padding: 1rem;
      border: 1px solid rgb(0 0 0 / 0.1);
      border-radius: 1rem;
      background: var(--app-surface, rgb(255 255 255 / 0.98));
      box-shadow: 0 18px 60px rgb(15 23 42 / 0.28);
      color: var(--mat-sys-on-surface);
    }
    :host-context(.dark) .business-tour { border-color: rgb(255 255 255 / 0.12); background: rgb(17 25 40 / 0.98); }
    /* Sits above the assistant button and the mobile bottom bar. */
    @media (max-width: 767px) { .business-tour { right: 1rem; bottom: 6rem; width: calc(100vw - 2rem); } }
  `],
})
export class BusinessTourComponent {
  private readonly auth = inject(AuthService);
  private readonly storagePrefix = 'ft:business-tour-completed:';
  private highlighted: HTMLElement | null = null;

  readonly isOpen = signal(false);
  readonly index = signal(0);
  readonly steps = signal<BusinessTourStep[]>(TOUR_STEPS);

  step(): BusinessTourStep { return this.steps()[this.index()]; }
  isLast(): boolean { return this.index() === this.steps().length - 1; }

  /** Opens the tour on demand, from the first step. */
  open(): void {
    this.steps.set(this.availableSteps(null));
    this.index.set(0);
    this.isOpen.set(true);
    this.highlight();
  }

  /** Opens the tour once per user, and never on top of the app-wide onboarding tour. */
  autoStart(): void {
    const userId = this.auth.currentUser()?.id;
    if (this.isOpen() || !userId || this.completed(userId) || document.querySelector('.tour-backdrop')) return;
    this.open();
  }

  go(delta: number): void {
    // Cards such as the summary appear only once their data has loaded, so availability is re-checked on every move.
    const current = this.step();
    const available = this.availableSteps(current);
    this.steps.set(available);
    this.index.set(Math.min(available.length - 1, Math.max(0, available.indexOf(current) + delta)));
    this.highlight();
  }

  @HostListener('document:keydown.escape')
  finish(): void {
    if (!this.isOpen()) return;
    this.clearHighlight();
    this.isOpen.set(false);
    const userId = this.auth.currentUser()?.id;
    if (!userId) return;
    try {
      localStorage.setItem(`${this.storagePrefix}${userId}`, 'true');
    } catch {
      // The tour still works when browser storage is unavailable.
    }
  }

  private availableSteps(keep: BusinessTourStep | null): BusinessTourStep[] {
    return TOUR_STEPS.filter((step) => step === keep || !step.target || this.targetElement(step.target));
  }

  private targetElement(target: string): HTMLElement | null {
    return document.querySelector<HTMLElement>(`[data-tour-target="${target}"]`);
  }

  private highlight(): void {
    this.clearHighlight();
    const target = this.step().target;
    const element = target ? this.targetElement(target) : null;
    if (!element) return;
    element.classList.add('onboarding-tour-target');
    this.highlighted = element;
    element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  }

  private clearHighlight(): void {
    this.highlighted?.classList.remove('onboarding-tour-target');
    this.highlighted = null;
  }

  private completed(userId: string): boolean {
    try {
      return localStorage.getItem(`${this.storagePrefix}${userId}`) === 'true';
    } catch {
      return false;
    }
  }
}
