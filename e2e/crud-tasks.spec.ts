import { test, expect } from '@playwright/test';
import { login, waitForDashboard, BASE_URL } from './fixtures';

test.describe('Dossier CRUD', () => {
  let createdTaskTitle = '';

  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="dossiers"]');
    await page.waitForSelector('#view-kanban', { state: 'visible', timeout: 10_000 });
  });

  test.afterEach(async ({ page }) => {
    if (createdTaskTitle) {
      await page.evaluate(async () => {
        const meRes = await fetch('/kantoor-dashboard/api/me.php');
        const me = await meRes.json();
        const token: string = me.user?.csrf_token || '';
        const res = await fetch('/kantoor-dashboard/api/tasks.php?action=list');
        const json = await res.json();
        if (!json.ok || !json.data) return;
        for (const task of json.data) {
          if (task.title && task.title.startsWith('E2E-')) {
            await fetch(`/kantoor-dashboard/api/tasks.php?id=${task.id}`, {
              method: 'DELETE',
              headers: { 'X-CSRF-Token': token },
            });
          }
        }
      });
      createdTaskTitle = '';
    }
  });

  test('nieuwe taak aanmaken', async ({ page }) => {
    await page.click('[data-on="new-dossier"]');
    const modal = page.locator('#task-modal');
    await expect(modal).toBeVisible();

    const clientOptions = await page.locator('#dossier-client option').count();
    if (clientOptions <= 1) {
      await page.click('[data-on="close-task-modal"]');
      test.skip();
      return;
    }

    const suffix = Date.now().toString();
    createdTaskTitle = `E2E-${suffix}`;

    await page.selectOption('#dossier-client', { index: 1 });
    await page.fill('#task-title', createdTaskTitle);
    await page.fill('#task-deadline', '2026-12-31');
    await page.click('[data-on="save-task"]');

    await expect(modal).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('#kanban-columns')).toContainText(createdTaskTitle);
  });

  test('taak bewerken', async ({ page }) => {
    // Maak eerst een test-taak aan
    await page.click('[data-on="new-dossier"]');
    const modal = page.locator('#task-modal');
    await expect(modal).toBeVisible();

    const clientOptions = await page.locator('#dossier-client option').count();
    if (clientOptions <= 1) {
      await page.click('[data-on="close-task-modal"]');
      test.skip();
      return;
    }

    const suffix = Date.now().toString();
    createdTaskTitle = `E2E-${suffix}`;

    await page.selectOption('#dossier-client', { index: 1 });
    await page.fill('#task-title', createdTaskTitle);
    await page.fill('#task-deadline', '2026-12-31');
    await page.click('[data-on="save-task"]');
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // Zoek de E2E-taak en bewerk die
    const e2eCard = page.locator('#kanban-columns .card').filter({ hasText: createdTaskTitle }).first();
    await expect(e2eCard).toBeVisible({ timeout: 5_000 });
    await e2eCard.locator('[data-on="edit-task"]').click();
    await expect(modal).toBeVisible();

    createdTaskTitle = `E2E-bewerkt-${suffix}`;
    await page.fill('#task-title', createdTaskTitle);
    await page.click('[data-on="save-task"]');

    await expect(modal).toBeHidden({ timeout: 10_000 });
  });

  test('taak verwijderen met bevestiging', async ({ page }) => {
    // Maak eerst een test-taak aan
    await page.click('[data-on="new-dossier"]');
    const modal = page.locator('#task-modal');
    await expect(modal).toBeVisible();

    const clientOptions = await page.locator('#dossier-client option').count();
    if (clientOptions <= 1) {
      await page.click('[data-on="close-task-modal"]');
      test.skip();
      return;
    }

    const suffix = Date.now().toString();
    createdTaskTitle = `E2E-${suffix}`;

    await page.selectOption('#dossier-client', { index: 1 });
    await page.fill('#task-title', createdTaskTitle);
    await page.fill('#task-deadline', '2026-12-31');
    await page.click('[data-on="save-task"]');
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // Verwijder alleen de E2E-taak
    const e2eCard = page.locator('#kanban-columns .card').filter({ hasText: createdTaskTitle }).first();
    await expect(e2eCard).toBeVisible({ timeout: 5_000 });

    await e2eCard.locator('[data-on="delete-task"]').click();

    const confirmModal = page.locator('#confirm-modal');
    await expect(confirmModal).toBeVisible();

    await page.click('[data-on="confirm-true"]');
    await expect(confirmModal).toBeHidden({ timeout: 5_000 });
    createdTaskTitle = '';
  });

  test('taak verwijderen annuleren', async ({ page }) => {
    // Maak eerst een test-taak aan
    await page.click('[data-on="new-dossier"]');
    const modal = page.locator('#task-modal');
    await expect(modal).toBeVisible();

    const clientOptions = await page.locator('#dossier-client option').count();
    if (clientOptions <= 1) {
      await page.click('[data-on="close-task-modal"]');
      test.skip();
      return;
    }

    const suffix = Date.now().toString();
    createdTaskTitle = `E2E-${suffix}`;

    await page.selectOption('#dossier-client', { index: 1 });
    await page.fill('#task-title', createdTaskTitle);
    await page.fill('#task-deadline', '2026-12-31');
    await page.click('[data-on="save-task"]');
    await expect(modal).toBeHidden({ timeout: 10_000 });

    const initialCount = await page.locator('#kanban-columns .card').count();

    // Annuleer verwijdering
    const e2eCard = page.locator('#kanban-columns .card').filter({ hasText: createdTaskTitle }).first();
    await expect(e2eCard).toBeVisible({ timeout: 5_000 });

    await e2eCard.locator('[data-on="delete-task"]').click();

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
