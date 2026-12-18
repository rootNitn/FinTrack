/**
 * Authenticated pages the Android app serves (route paths as declared in `app.routes.ts`). Everything else is
 * web-only: on Android the router sends it to the dashboard. So UI that Android shows must never link to a page
 * outside this list - guard such links with `Capacitor.isNativePlatform()` or add the page here.
 */
export const ANDROID_SHELL_PAGES: readonly string[] = [
  '', 'dashboard', 'expenses', 'income', 'transactions', 'money-tracker', 'habits', 'banks', 'banks/:id', 'credit-cards', 'credit-cards/:id',
  'goals', 'investments', 'stocks', 'crypto', 'investment-comparison', 'fd/portfolio', 'mutual-funds', 'mutual-funds/:key',
  'analytics', 'financial-health', 'financial-level', 'ai-insights',
  'health', 'health/body-metrics', 'health/vitals', 'health/workouts',
  'health/medications', 'health/appointments', 'health/goals', 'health/reports', 'health/reports/compare', 'health/reports/:id', 'health/wellness-plan/:id',
  'notifications', 'settings', 'profile', 'change-password',
];
