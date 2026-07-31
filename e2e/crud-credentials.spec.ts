import { test, expect } from '@playwright/test';
import { login, waitForDashboard, BASE_URL } from './fixtures';

test.describe('Credentials CRUD', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="credentials"]');
    await page.waitForSelector('#view-credentials', { state: 'visible', timeout: 10_000 });
  });

  test('nieuwe credential aanmaken', async ({ page }) => {
    await page.click('[data-on="add-credential"]');
    const modal = page.locator('#credential-modal');
    await expect(modal).toBeVisible();

    await page.fill('#credential-site-name', 'E2E Test Site');
    await page.fill('#credential-username', 'testuser');
    await page.fill('#credential-password', 'testpass123');

    const response = page.waitForResponse(resp => resp.url().includes('/api/credentials.php') && resp.request().method() === 'POST');
    await page.click('[data-on="save-credential"]');
    await response;

    await expect(modal).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('#view-credentials')).toContainText('E2E Test Site');
  });

  test('credential bewerken', async ({ page }) => {
    const editBtn = page.locator('[data-on="edit-credential"]').first();
    const count = await editBtn.count();
    if (count === 0) {
      test.skip();
      return;
    }

    await editBtn.click();
    const modal = page.locator('#credential-modal');
    await expect(modal).toBeVisible();

    await page.fill('#credential-notes', 'Bijgewerkt via E2E test');
    await page.click('[data-on="save-credential"]');

    await expect(modal).toBeHidden({ timeout: 10_000 });
  });

  test('credential verwijderen bevestiging via native confirm', async ({ page }) => {
    const deleteBtn = page.locator('[data-on="delete-credential"]').first();
    const count = await deleteBtn.count();
    if (count === 0) {
      test.skip();
      return;
    }

    page.on('dialog', dialog => dialog.accept());
    await deleteBtn.click();

    await page.waitForTimeout(1000);
  });

  test('credential modal sluiten met Escape', async ({ page }) => {
    await page.click('[data-on="add-credential"]');
    const modal = page.locator('#credential-modal');
    await expect(modal).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
  });

  test('credential modal sluiten met Annuleren', async ({ page }) => {
    await page.click('[data-on="add-credential"]');
    const modal = page.locator('#credential-modal');
    await expect(modal).toBeVisible();

    await page.click('[data-on="close-credential-modal"]');
    await expect(modal).toBeHidden();
  });

  test('zoekbalk filtert credentials', async ({ page }) => {
    const search = page.locator('#credentials-search');
    await expect(search).toBeVisible();

    await search.fill('nonexistent12345');
    await page.waitForTimeout(300);

    const cards = page.locator('.credentials-card');
    const count = await cards.count();
    expect(count).toBe(0);
  });
});
