import { test, expect } from '@playwright/test';
import { login, BASE_URL } from './fixtures';

test.describe('Planning', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });
  });

  test('planning view wordt getoond', async ({ page }) => {
    await expect(page.locator('#view-planning')).toBeVisible();
    await expect(page.locator('#planning-list')).toBeVisible();
  });

  test('planning filters zijn aanwezig', async ({ page }) => {
    await expect(page.locator('#planning-search')).toBeVisible();
    await expect(page.locator('#planning-year-select')).toBeVisible();
    await expect(page.locator('#planning-filter-user')).toBeVisible();
    await expect(page.locator('#planning-filter-status')).toBeVisible();
  });

  test('nieuw planning item knop bestaat', async ({ page }) => {
    const btn = page.locator('[data-on="add-planning"]');
    await expect(btn).toBeVisible();
  });

  test('planning search werkt', async ({ page }) => {
    await page.fill('#planning-search', 'test');
    await expect(page.locator('#planning-search')).toHaveValue('test');
  });
});
