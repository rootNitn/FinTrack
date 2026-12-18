import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { TokenStorageService } from '../services/token-storage.service';

const AUTH_FREE_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/google-login',
  '/auth/2fa/verify-login',
];

function isAuthFreePath(url: string): boolean {
  return AUTH_FREE_PATHS.some((path) => url.includes(path));
}

/** A refresh only ends the session when the server rejected the refresh token (401/403). A network
 * failure or a 5xx on the refresh call must not log the user out. Non-HTTP errors come from the
 * Android native session plugin, which only rejects when the stored session is unusable. */
function refreshRejectedSession(error: unknown): boolean {
  return !(error instanceof HttpErrorResponse) || error.status === 401 || error.status === 403;
}

/**
 * Attaches the in-memory access token to outgoing API requests, and on a 401
 * (expired access token) attempts a single silent refresh + retry before
 * giving up and forcing a re-login.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const tokenStorage = inject(TokenStorageService);
  const authService = inject(AuthService);
  const router = inject(Router);

  const accessToken = tokenStorage.getAccessToken();
  const isApiRequest = req.url.includes('/api/v1');
  const authReq =
    isApiRequest && accessToken && !isAuthFreePath(req.url)
      ? req.clone({ setHeaders: { Authorization: `Bearer ${accessToken}` } })
      : req;

  return next(authReq).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        isApiRequest &&
        !isAuthFreePath(req.url) &&
        authService.hasRefreshToken()
      ) {
        return authService.refresh().pipe(
          // `catchError` sits on the refresh call itself: errors from the retried request below
          // (a 400 validation error, 403, 500 …) must reach the caller without ending the session.
          catchError(async (refreshError: unknown) => {
            if (refreshRejectedSession(refreshError)) {
              await authService.invalidateSession();
              await router.navigate(['/auth/login']);
            }
            throw refreshError;
          }),
          switchMap((auth) => next(req.clone({ setHeaders: { Authorization: `Bearer ${auth.accessToken}` } })))
        );
      }
      return throwError(() => error);
    })
  );
};
