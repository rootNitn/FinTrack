import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { PlanTier } from '../models/auth.model';

/** Restricts a route to users on `minPlan` or higher (FREE < PLUS < PRO); assumes authGuard
 * already ran. Redirects to the upgrade page (with the blocked path + required plan) instead of
 * silently bouncing to the dashboard, so the user understands why access was denied.
 * The Android app has no billing page, so there it explains the requirement in a toast and
 * stays on the current page (or opens the dashboard when this is the first navigation). */
export function planGuard(minPlan: PlanTier): CanActivateFn {
  return (_route, state) => {
    const authService = inject(AuthService);
    const router = inject(Router);

    if (authService.hasPlan(minPlan)) return true;

    if (Capacitor.isNativePlatform()) {
      const plan = minPlan.charAt(0) + minPlan.slice(1).toLowerCase();
      inject(ToastService).info(`This feature is part of the ${plan} plan.`);
      return router.navigated ? false : router.createUrlTree(['/dashboard']);
    }

    return router.createUrlTree(['/billing/upgrade'], { queryParams: { required: minPlan, from: state.url } });
  };
}
