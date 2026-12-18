import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, tap, throwError } from 'rxjs';
import { ToastService } from '../services/toast.service';

/** Maps failed HTTP responses to a user-facing toast, then re-throws for local handling. Components don't need their own error toast for a failed request. */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const toast = inject(ToastService);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) {
        toast.error('An unexpected error occurred.');
        return throwError(() => error);
      }
      // Let 401s on auth-refresh flow bubble silently; authInterceptor handles those.
      if (error.status === 401) return throwError(() => error);

      // File downloads (responseType 'blob') deliver the JSON error body as a Blob.
      if (error.error instanceof Blob) {
        return from(readBlobMessage(error.error, error.status)).pipe(
          tap((message) => toast.httpError(message)),
          switchMap(() => throwError(() => error))
        );
      }

      toast.httpError(extractMessage(error.error, error.status));
      return throwError(() => error);
    })
  );
};

async function readBlobMessage(blob: Blob, status: number): Promise<string> {
  try {
    return extractMessage(JSON.parse(await blob.text()), status);
  } catch {
    return extractMessage(null, status);
  }
}

/** The first message of a zod `flatten().fieldErrors` object (`{ field: ['message', …] }`). */
function firstFieldError(errors: unknown): string | null {
  if (!errors || typeof errors !== 'object') return null;
  for (const messages of Object.values(errors)) {
    if (Array.isArray(messages)) {
      const first = messages.find((m): m is string => typeof m === 'string' && m.length > 0);
      if (first) return first;
    }
  }
  return null;
}

export function extractMessage(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string') {
    // "Validation failed" alone does not tell the user what to fix — append the first field error.
    const detail = firstFieldError((body as { errors?: unknown }).errors);
    return detail ? `${body.message}: ${detail}` : body.message;
  }
  if (status === 0) {
    return 'Unable to reach the server. Please check your connection.';
  }
  return `Request failed (${status})`;
}
