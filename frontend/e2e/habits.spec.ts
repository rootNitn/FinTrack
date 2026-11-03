import { test, expect } from '@playwright/test';
import { loginAsDemo } from './helpers/auth';

test('daily habits retain checkmarks, edit targets and fit phone and desktop grids', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.addLocatorHandler(page.locator('app-onboarding-tour [role="dialog"]'), async () => {
    await page.locator('app-onboarding-tour').getByRole('button', { name: 'Skip tour', exact: true }).first().click();
  });
  await loginAsDemo(page);
  await page.goto('/habits');
  await expect(page.getByRole('region', { name: 'Monthly habit progress' })).toBeVisible();
  const name = `Water test ${Date.now()}`;
  const today = new Date();
  const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const firstDay = `${month}-01`;
  const row = page.getByRole('row').filter({ hasText: name });
  let created = false;

  try {
    await page.getByRole('button', { name: 'Add habit', exact: true }).first().click();
    await page.getByLabel('Habit name').fill(name);
    await page.getByLabel('Daily target (optional)').fill('2 L');
    await page.getByLabel('Start date').fill(firstDay);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(row).toBeVisible();
    created = true;
    const cell = row.locator(`[role="checkbox"][data-date="${firstDay}"]`);
    await cell.click();
    await expect(cell).toHaveAttribute('aria-checked', 'true');

    await page.reload();
    await expect(cell).toHaveAttribute('aria-checked', 'true');
    await row.getByRole('button', { name: `Options for ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Edit habit' }).click();
    await page.getByLabel('Daily target (optional)').fill('2.5 L');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(row).toContainText('2.5 L');
    await expect(cell).toHaveAttribute('aria-checked', 'true');

    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(documentWidth, `Habit grid overflows at ${width}px`).toBeLessThanOrEqual(width + 1);
      const label = row.getByRole('rowheader');
      await page.locator('.habit-grid-scroll').evaluate((element) => { element.scrollLeft = 440; });
      await expect.poll(() => label.evaluate((element) => {
        const grid = element.closest('.habit-grid-scroll')!;
        return Math.abs(element.getBoundingClientRect().left - grid.getBoundingClientRect().left);
      })).toBeLessThan(3);
      await page.screenshot({ path: testInfo.outputPath(`habits-${width}.png`), fullPage: true });
      await page.locator('.habit-grid-scroll').evaluate((element) => { element.scrollLeft = 0; });
    }

    await cell.click();
    await expect(cell).toHaveAttribute('aria-checked', 'false');
    await page.reload();
    await expect(cell).toHaveAttribute('aria-checked', 'false');
    await page.getByRole('button', { name: 'Next month', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Monthly habit progress' })).toBeVisible();
    await expect(row.getByRole('checkbox').first()).toBeDisabled();

    await page.getByLabel('Month', { exact: true }).fill('2028-02');
    await expect(page.locator('.day-heading')).toHaveCount(29);
  } finally {
    if (created) {
      await Promise.all([
        page.waitForResponse((response) => response.url().includes('/api/v1/habits?') && response.request().method() === 'GET'),
        page.goto('/habits'),
      ]);
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: `Options for ${name}` }).click();
      await page.getByRole('menuitem', { name: 'Delete habit' }).click();
      await Promise.all([
        page.waitForResponse((response) => response.url().includes('/api/v1/habits/') && response.request().method() === 'DELETE'),
        page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click(),
      ]);
      await expect(row).toHaveCount(0);
      await expect(page.getByRole('region', { name: 'Monthly habit progress' })).toBeVisible();
      await expect(row).toHaveCount(0);
    }
  }
});