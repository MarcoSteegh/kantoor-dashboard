import { test, expect } from '@playwright/test';
import { login, BASE_URL } from './fixtures';

test.describe('Toegang (Credentials)', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.click('.main-tab[data-mode="credentials"]');
    await page.waitForSelector('#view-credentials', { state: 'visible', timeout: 10_000 });
  });

  test('credentials view wordt getoond', async ({ page }) => {
    await expect(page.locator('#view-credentials')).toBeVisible();
  });

  test('zoekbalk aanwezig', async ({ page }) => {
    const search = page.locator('#credentials-search');
    await expect(search).toBeVisible();
  });

  test('categorie filter aanwezig', async ({ page }) => {
    const filter = page.locator('#credentials-category-filter');
    await expect(filter).toBeVisible();
  });

  test('nieuwe credential knop aanwezig', async ({ page }) => {
    const btn = page.locator('[data-on="add-credential"]');
    await expect(btn).toBeVisible();
  });

  test('open modal en sluit weer', async ({ page }) => {
    await page.click('[data-on="add-credential"]');
    const modal = page.locator('#credential-modal');
    await expect(modal).toBeVisible();

    await page.click('#credential-modal [data-on="close-credential-modal"]');
    await expect(modal).toBeHidden();
  });
});
