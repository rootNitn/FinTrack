import { Page, expect } from '@playwright/test';

/** Logs in via the "Try Demo" button on the login page and waits for the app shell to load. */
export async function loginAsDemo(page: Page): Promise<void> {
  await openLogin(page);
  await page.getByRole('button', { name: /try demo/i }).click();
  await expect(page).toHaveURL('/dashboard', { timeout: 20_000 });
  await expect(page.locator('main')).toBeVisible();
}

export async function loginAsAdmin(page: Page): Promise<void> {
  await openLogin(page);
  await page.getByLabel('Email', { exact: true }).fill('admin@financetracker.local');
  await page.getByLabel('Password', { exact: true }).fill('Admin@1234');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/dashboard', { timeout: 20_000 });
  await expect(page.locator('main')).toBeVisible();
}

async function openLogin(page: Page): Promise<void> {
  // The tour loads on idle and can open while a form or menu is already in use.
  await page.addLocatorHandler(page.locator('app-onboarding-tour [role="dialog"]'), async (tour) => {
    await tour.getByRole('button', { name: 'Skip tour', exact: true }).first().dispatchEvent('click');
  });
  const response = await page.goto('/auth/login', { waitUntil: 'domcontentloaded' });
  expect(response?.ok(), 'The web app must serve the sign-in route').toBe(true);
}
