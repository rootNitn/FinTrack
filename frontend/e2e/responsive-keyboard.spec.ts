import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers/auth';

const viewports = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];

const routesByArea = {
  'daily finances': [
    '/dashboard', '/calendar', '/expenses', '/income', '/money-tracker', '/habits',
    '/credit-cards', '/goals', '/family-members', '/upcoming-bills', '/notifications',
  ],
  'investments and planning': [
    '/investments', '/mutual-funds', '/stocks', '/crypto', '/news', '/investment-comparison',
    '/calculators', '/calculators/hra', '/calculators/gratuity', '/calculators/leave-encashment',
    '/fd/calculator', '/fd/compare', '/fd/ladder', '/fd/admin', '/financial-health', '/financial-level',
  ],
  'health': [
    '/health', '/health/body-metrics', '/health/vitals', '/health/workouts', '/health/medications',
    '/health/appointments', '/health/goals', '/health/reports', '/health/reports/compare',
  ],
  'tax and account': [
    '/tax', '/tax/calculator', '/tax/capital-gains', '/tax/advance-tax', '/tax/planner',
    '/tax/reports', '/tax/workspace', '/tax/itr-filing', '/tax/history', '/tax/documents',
    '/tax/imports', '/tax/admin', '/business', '/reports', '/ai-insights', '/profile',
    '/change-password', '/settings', '/admin', '/support-tickets', '/support-tickets/admin', '/billing/upgrade',
  ],
};

async function openScreen(page: Page, path: string): Promise<void> {
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
  expect(response?.ok()).toBe(true);
  await expect(page.locator('main router-outlet + *').first()).toBeVisible();
  await expect(page).toHaveURL(path);
}

async function expectNoPageOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    const main = document.querySelector('main');
    return Math.max(root.scrollWidth - root.clientWidth, main ? main.scrollWidth - main.clientWidth : 0);
  });
  expect.soft(overflow, label).toBeLessThanOrEqual(1);
}

for (const [area, routes] of Object.entries(routesByArea)) {
  test(`${area} fit at phone and desktop widths`, async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      for (const route of routes) {
        await test.step(`${route} at ${viewport.width}px`, async () => {
          await openScreen(page, route);
          await expectNoPageOverflow(page, `${route} overflows at ${viewport.width}px`);
        });
      }
    }
  });
}

test('public sign-in and account forms fit on a phone and desktop', async ({ page }) => {
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    for (const route of ['/auth/login', '/auth/register', '/auth/forgot-password']) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
      await expectNoPageOverflow(page, `${route} overflows at ${viewport.width}px`);
      await page.getByLabel('Email', { exact: true }).focus();
      await page.keyboard.press('Tab');
      await expect(page.getByLabel('Email', { exact: true })).not.toBeFocused();
    }
    await page.goto('/auth/reset-password?token=' + '0'.repeat(64), { waitUntil: 'domcontentloaded' });
    const password = page.getByLabel('New password', { exact: true });
    await expect(password).toBeVisible();
    await expectNoPageOverflow(page, `Password reset overflows at ${viewport.width}px`);
    await password.focus();
    await page.keyboard.press('Tab');
    await expect(password).not.toBeFocused();
  }
});

test('the onboarding form fits on a phone and desktop', async ({ page }) => {
  await loginAsAdmin(page);
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.goto('/onboarding', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'What is your primary financial goal?' })).toBeVisible();
    await expectNoPageOverflow(page, `Onboarding overflows at ${viewport.width}px`);
  }
});

test('expense, income, investment, goal and medication forms work by keyboard', async ({ page }) => {
  test.setTimeout(90_000);
  await loginAsAdmin(page);
  const dialogs = [
    ['/expenses', 'Add Expense'], ['/income', 'Add Income'], ['/investments', 'Add Investment'],
    ['/goals', 'Add Goal'], ['/health/medications', 'Add Medication'],
  ];
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    for (const [route, title] of dialogs) {
      await test.step(`${title} at ${viewport.width}px`, async () => {
        await openScreen(page, route);
        const opener = page.getByRole('button', { name: new RegExp(title, 'i') }).first();
        await opener.focus();
        await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog', { name: title });
        await expect(dialog).toBeVisible();
        const box = (await dialog.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
        await page.keyboard.press('Tab');
        await expect(dialog.locator(':focus')).toHaveCount(1);
        await page.keyboard.press('Shift+Tab');
        await expect(dialog.locator(':focus')).toHaveCount(1);
        if (title === 'Add Expense') {
          await page.keyboard.press('Escape');
        } else {
          await dialog.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
        }
        await expect(dialog).toBeHidden();
        await expect(opener).toBeFocused();
      });
    }
  }
});

test('keyboard opens an admin table menu and changes the market news filter', async ({ page }) => {
  await loginAsAdmin(page);
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await openScreen(page, '/admin');
    await page.getByRole('tab', { name: 'Users', exact: true }).press('Enter');
    const table = page.getByRole('region', { name: 'Scrollable results' });
    await table.focus();
    await expect(table).toBeFocused();
    const actions = table.getByRole('button', { name: 'User actions' }).first();
    await actions.focus();
    await expect(actions).toBeFocused();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitem').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(actions).toBeFocused();

    await openScreen(page, '/news');
    const stocks = page.getByRole('group', { name: 'News categories' }).getByRole('button', { name: 'Stocks' });
    await stocks.press('Space');
    await expect(stocks).toHaveAttribute('aria-pressed', 'true');
  }
});

test('background status reports failures and preserves the last success', async ({ page, context }) => {
  const lastSuccessAt = '2026-12-01T08:00:00Z';
  const lastCompletedAt = '2026-12-01T09:00:00Z';
  for (const [group, label] of [['news', 'Market news'], ['reminders', 'Budget alerts']]) {
    await context.route(`**/api/v1/background-status/${group}`, (route) => route.fulfill({
      json: { success: true, data: [{
        id: group,
        label,
        result: 'FAILED',
        lastSuccessAt,
        lastCompletedAt,
        overdue: false,
      }] },
    }));
  }
  await loginAsAdmin(page);
  await openScreen(page, '/news');
  const newsStatus = page.locator('app-background-status');
  await expect(newsStatus).toContainText('Latest attempt failed');
  await expect(newsStatus).toContainText('Last successful refresh');
  await expect(newsStatus).toContainText('Last attempt');
  await openScreen(page, '/notifications');
  const reminders = page.locator('app-background-status');
  await reminders.locator('summary').press('Enter');
  await expect(reminders.getByText('Budget alerts')).toBeVisible();
  await expect(reminders).toContainText('1 needs attention');
});
