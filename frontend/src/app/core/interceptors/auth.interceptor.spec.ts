import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { TokenStorageService } from '../services/token-storage.service';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  const API = 'http://localhost:4000/api/v1';
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: { hasRefreshToken: jasmine.Spy; refresh: jasmine.Spy; invalidateSession: jasmine.Spy };
  let router: { navigate: jasmine.Spy };

  beforeEach(() => {
    auth = {
      hasRefreshToken: jasmine.createSpy().and.returnValue(true),
      refresh: jasmine.createSpy().and.returnValue(of({ accessToken: 'new-token' })),
      invalidateSession: jasmine.createSpy().and.resolveTo(undefined),
    };
    router = { navigate: jasmine.createSpy().and.resolveTo(true) };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: router },
        { provide: TokenStorageService, useValue: { getAccessToken: () => 'old-token' } },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  it('retries once with the refreshed token after a 401', (done) => {
    http.get(`${API}/expenses`).subscribe((body) => {
      expect(body).toEqual({ ok: true });
      done();
    });
    backend.expectOne(`${API}/expenses`).flush({}, { status: 401, statusText: 'Unauthorized' });
    const retry = backend.expectOne(`${API}/expenses`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer new-token');
    retry.flush({ ok: true });
  });

  it('does NOT end the session when the retried request fails with a non-auth error', (done) => {
    http.post(`${API}/expenses`, {}).subscribe({
      error: (err: HttpErrorResponse) => {
        // A validation error after a silent refresh used to log the user out.
        expect(err.status).toBe(400);
        expect(auth.invalidateSession).not.toHaveBeenCalled();
        expect(router.navigate).not.toHaveBeenCalled();
        done();
      },
    });
    backend.expectOne(`${API}/expenses`).flush({}, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(`${API}/expenses`).flush({ message: 'Validation failed' }, { status: 400, statusText: 'Bad Request' });
  });

  it('ends the session when the refresh token itself is rejected', (done) => {
    auth.refresh.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    http.get(`${API}/expenses`).subscribe({
      error: () => {
        expect(auth.invalidateSession).toHaveBeenCalled();
        expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
        done();
      },
    });
    backend.expectOne(`${API}/expenses`).flush({}, { status: 401, statusText: 'Unauthorized' });
  });

  it('keeps the session when the refresh call fails because the network is down', (done) => {
    auth.refresh.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    http.get(`${API}/expenses`).subscribe({
      error: () => {
        expect(auth.invalidateSession).not.toHaveBeenCalled();
        done();
      },
    });
    backend.expectOne(`${API}/expenses`).flush({}, { status: 401, statusText: 'Unauthorized' });
  });

  it('does not try to refresh on a wrong 2FA code or Google login failure', (done) => {
    http.post(`${API}/auth/2fa/verify-login`, {}).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        expect(auth.refresh).not.toHaveBeenCalled();
        done();
      },
    });
    backend.expectOne(`${API}/auth/2fa/verify-login`).flush({}, { status: 401, statusText: 'Unauthorized' });
  });
});
