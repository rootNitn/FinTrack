import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

/** A small "?" that explains a term on hover, focus or tap. */
@Component({
  selector: 'app-help-tip',
  imports: [MatIconModule, MatTooltipModule],
  template: `
    <button
      type="button"
      class="help-tip"
      aria-label="What does this mean?"
      matTooltipPosition="above"
      [matTooltip]="text()"
      #tip="matTooltip"
      (click)="tip.show(); $event.stopPropagation()"
    >
      <mat-icon>help_outline</mat-icon>
    </button>
  `,
  styles: [`
    :host { display: inline-flex; vertical-align: middle; }
    .help-tip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 1.25rem;
      height: 1.25rem;
      margin-left: 0.2rem;
      padding: 0;
      border: 0;
      border-radius: 9999px;
      background: transparent;
      color: inherit;
      opacity: 0.5;
      cursor: help;
    }
    .help-tip:hover, .help-tip:focus-visible { opacity: 0.9; }
    .help-tip:focus-visible { outline: 2px solid var(--mat-sys-primary, #2563eb); outline-offset: 1px; }
    mat-icon { width: 1rem; height: 1rem; font-size: 1rem; }
  `],
})
export class HelpTipComponent {
  readonly text = input.required<string>();
}
