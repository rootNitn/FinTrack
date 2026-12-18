import { Injectable, Injector, inject } from '@angular/core';

const DEFAULT_DURATION_MS = 4000;
/**
 * How long after the global error interceptor has toasted a failed HTTP request a component's own
 * `toast.error()` is treated as a duplicate of it. A component's error callback runs synchronously
 * after the interceptor, so a few hundred ms is plenty.
 */
const HTTP_ERROR_DEDUPE_MS = 500;

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly injector = inject(Injector);
  private lastHttpErrorAt = 0;

  success(message: string): Promise<void> {
    return this.show(message, 'toast-success');
  }

  /**
   * Error toast. Ignored right after `httpError()` has already reported a failed request: MatSnackBar
   * shows one toast at a time, so a component's generic "Failed to …" text used to replace the more
   * specific message the interceptor had just shown from the server's response.
   */
  async error(message: string): Promise<void> {
    if (Date.now() - this.lastHttpErrorAt < HTTP_ERROR_DEDUPE_MS) return;
    await this.show(message, 'toast-error');
  }

  /** Used by the global HTTP error interceptor for failed requests; component code should use `error()`. */
  httpError(message: string): Promise<void> {
    this.lastHttpErrorAt = Date.now();
    return this.show(message, 'toast-error');
  }

  info(message: string): Promise<void> {
    return this.show(message, 'toast-info');
  }

  private async show(message: string, panelClass: string): Promise<void> {
    try {
      const { MatSnackBar } = await import('@angular/material/snack-bar');
      this.injector.get(MatSnackBar).open(message, 'Dismiss', {
        duration: DEFAULT_DURATION_MS,
        horizontalPosition: 'end',
        verticalPosition: 'top',
        panelClass,
      });
    } catch (error) {
      console.error('Could not display notification', error);
    }
  }
}
