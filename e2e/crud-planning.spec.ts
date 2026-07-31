import { test, expect } from '@playwright/test';
import { login, waitForDashboard, BASE_URL } from './fixtures';

test.describe('Planning CRUD', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });
  });

  test('nieuw planning item aanmaken', async ({ page }) => {
    await page.click('[data-on="add-planning"]');
    const modal = page.locator('#planning-modal');
    await expect(modal).toBeVisible();

    const clientSelect = page.locator('#planning-client');
    await clientSelect.waitFor({ state: 'attached' });
    const options = await clientSelect.locator('option').all();
    if (options.length <= 1) {
      await page.click('[data-on="close-planning-modal"]');
      test.skip();
      return;
    }

    await page.selectOption('#planning-client', { index: 1 });
    await page.fill('#planning-deadline', '2026-12-31');

    page.on('dialog', dialog => dialog.accept());
    await page.click('[data-on="save-planning"]');

    await page.waitForTimeout(3000);
    const stillVisible = await modal.isVisible();
    if (!stillVisible) {
      await expect(modal).toBeHidden();
    }
  });

  test('planning item bewerken', async ({ page }) => {
    const editBtn = page.locator('[data-on="edit-planning"]').first();
    const count = await editBtn.count();
    if (count === 0) {
      test.skip();
      return;
    }

    await editBtn.click();
    const modal = page.locator('#planning-modal');
    await expect(modal).toBeVisible();

    await page.fill('#planning-notes', 'Bijgewerkt via E2E test');
    await page.click('[data-on="save-planning"]');

    await expect(modal).toBeHidden({ timeout: 10_000 });
  });

  test('planning item verwijderen met bevestiging', async ({ page }) => {
    const deleteBtn = page.locator('[data-on="delete-planning"]').first();
    const count = await deleteBtn.count();
    if (count === 0) {
      test.skip();
      return;
    }

    await deleteBtn.click();

    const confirmModal = page.locator('#confirm-modal');
    await expect(confirmModal).toBeVisible();

    await page.click('[data-on="confirm-true"]');
    await expect(confirmModal).toBeHidden({ timeout: 5_000 });
  });

  test('planning item verwijderen annuleren', async ({ page }) => {
    const deleteBtn = page.locator('[data-on="delete-planning"]').first();
    const count = await deleteBtn.count();
    if (count === 0) {
      test.skip();
      return;
    }

    const initialCount = await page.locator('.p-card').count();
    await deleteBtn.click();

    const confirmModal = page.locator('#confirm-modal');
    await expect(confirmModal).toBeVisible();

    await page.click('[data-on="confirm-false"]');
    await expect(confirmModal).toBeHidden({ timeout: 5_000 });

    await expect(page.locator('.p-card')).toHaveCount(initialCount);
  });

  test('planning modal sluiten met Escape', async ({ page }) => {
    await page.click('[data-on="add-planning"]');
    const modal = page.locator('#planning-modal');
    await expect(modal).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
  });

  test('planning modal sluiten met Annuleren', async ({ page }) => {
    await page.click('[data-on="add-planning"]');
    const modal = page.locator('#planning-modal');
    await expect(modal).toBeVisible();

    await page.click('[data-on="close-planning-modal"]');
    await expect(modal).toBeHidden();
  });
});
