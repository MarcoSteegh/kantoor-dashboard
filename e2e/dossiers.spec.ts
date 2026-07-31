import { test, expect } from '@playwright/test';
import { login, BASE_URL } from './fixtures';

test.describe('Dossiers', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.click('.main-tab[data-mode="dossiers"]');
    await page.waitForSelector('#view-kanban', { state: 'visible', timeout: 10_000 });
  });

  test('kanban bord wordt getoond', async ({ page }) => {
    const kanban = page.locator('#kanban-columns');
    await expect(kanban).toBeVisible();
  });

  test('sub-tabs wisselen werkt', async ({ page }) => {
    await page.click('.tab[data-tab="calendar"]');
    await expect(page.locator('#view-calendar')).toBeVisible();

    await page.click('.tab[data-tab="summary"]');
    await expect(page.locator('#view-summary')).toBeVisible();

    await page.click('.tab[data-tab="kanban"]');
    await expect(page.locator('#view-kanban')).toBeVisible();
  });

  test('filter-balk is zichtbaar', async ({ page }) => {
    await expect(page.locator('#search-input')).toBeVisible();
    await expect(page.locator('#filter-user')).toBeVisible();
    await expect(page.locator('#filter-status')).toBeVisible();
  });

  test('nieuwe taak knop bestaat', async ({ page }) => {
    const btn = page.locator('[data-on="new-dossier"]');
    await expect(btn).toBeVisible();
  });
});
