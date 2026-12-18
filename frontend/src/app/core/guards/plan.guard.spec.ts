import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { planGuard } from './plan.guard';

describe('planGuard', () => {
  let hasPlan: jasmine.Spy;
  let toast: jasmine.SpyObj<ToastService>;
  let router: Router;

  const run = (minPlan: 'PLUS' | 'PRO') =>
    TestBed.runInInjectionContext(() => planGuard(minPlan)({} as ActivatedRouteSnapshot, { url: '/analytics' } as RouterStateSnapshot));

  beforeEach(() => {
    hasPlan = jasmine.createSpy('hasPlan');
    toast = jasmine.createSpyObj('ToastService', ['info']);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: { hasPlan } }, { provide: ToastService, useValue: toast }],
    });
    router = TestBed.inject(Router);
  });

  it('lets a user with the plan through', () => {
    hasPlan.and.returnValue(true);

    expect(run('PLUS')).toBeTrue();
  });

  it('sends a web user without the plan to the upgrade page, remembering where they were going', () => {
    hasPlan.and.returnValue(false);
    spyOn(Capacitor, 'isNativePlatform').and.returnValue(false);

    const result = run('PRO') as UrlTree;

    expect(router.serializeUrl(result)).toBe('/billing/upgrade?required=PRO&from=%2Fanalytics');
    expect(toast.info).not.toHaveBeenCalled();
  });

  describe('on Android, which has no upgrade page', () => {
    beforeEach(() => {
      hasPlan.and.returnValue(false);
      spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);
    });

    it('explains the plan requirement and stays on the current page', () => {
      router.navigated = true;

      expect(run('PLUS')).toBeFalse();
      expect(toast.info).toHaveBeenCalledWith('This feature is part of the Plus plan.');
    });

    it('opens the dashboard when it is the very first navigation', () => {
      router.navigated = false;

      const result = run('PRO') as UrlTree;

      expect(router.serializeUrl(result)).toBe('/dashboard');
      expect(toast.info).toHaveBeenCalledWith('This feature is part of the Pro plan.');
    });
  });
});
