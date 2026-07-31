import { test, expect } from '@playwright/test';
import { login, waitForDashboard, BASE_URL } from './fixtures';

test.describe('Dossier CRUD', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="dossiers"]');
    await page.waitForSelector('#view-kanban', { state: 'visible', timeout: 10_000 });
  });

  test('nieuwe taak aanmaken', async ({ page }) => {
    await page.click('[data-on="new-dossier"]');
    const modal = page.locator('#task-modal');
    await expect(modal).toBeVisible();

    await page.selectOption('#dossier-client', { index: 1 });
    await page.fill('#task-title', 'E2E test taak');
    await page.fill('#task-deadline', '2026-12-31');
    await page.click('[data-on="save-task"]');

    await expect(modal).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('#kanban-columns')).toContainText('E2E test taak');
  });

  test('taak bewerken', async ({ page }) => {
    const cards = page.locator('.card');
    const count = await cards.count();
    if (count === 0) {
      test.skip();
      return;
    }

    await cards.first().locator('[data-on="edit-task"]').click();
    const modal = page.locator('#task-modal');
    await expect(modal).toBeVisible();

    await page.fill('#task-title', 'Bijgewerkte taak');
    await page.click('[data-on="save-task"]');

    await expect(modal).toBeHidden({ timeout: 10_000 });
  });

  test('taak verwijderen met bevestiging', async ({ page }) => {
    const cards = page.locator('.card');
    const count = await cards.count();
    if (count === 0) {
      test.skip();
      return;
    }

    await cards.first().locator('[data-on="delete-task"]').click();

    const confirmModal = page.locator('#confirm-modal');
    await expect(confirmModal).toBeVisible();

    await page.click('[data-on="confirm-true"]');
    await expect(confirmModal).toBeHidden({ timeout: 5_000 });
  });

  test('taak verwijderen annuleren', async ({ page }) => {
    const cards = page.locator('.card');
    const count = await cards.count();
    if (count === 0) {
      test.skip();
      return;
    }

    const initialCount = count;
    await cards.first().locator('[data-on="delete-task"]').click();

    const confirmModal = page.locator('#confirm-modal');
    await expect(confirmModal).toBeVisible();

    await page.click('[data-on="confirm-false"]');
    await expect(confirmModal).toBeHidden({ timeout: 5_000 });

    await expect(page.locator('#kanban-columns .card')).toHaveCount(initialCount);
  });

  test('taak modal sluiten met Escape', async ({ page }) => {
    await page.click('[data-on="new-dossier"]');
    const modal = page.locator('#task-modal');
    await expect(modal).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
  });

  test('taak modal sluiten met Annuleren', async ({ page }) => {
    await page.click('[data-on="new-dossier"]');
    const modal = page.locator('#task-modal');
    await expect(modal).toBeVisible();

    await page.click('[data-on="close-task-modal"]');
    await expect(modal).toBeHidden();
  });
});
