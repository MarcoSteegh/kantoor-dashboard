import { test, expect, type Page } from '@playwright/test';
import { login, waitForDashboard, BASE_URL } from './fixtures';

test.describe('Dossier CRUD', () => {
  let createdTaskTitle = '';

  // Wacht tot de klant-select gevuld is. De modal vult de dropdown reactief zodra de
  // klanten geladen zijn (planning-clients-updated); alleen skippen bij écht geen klanten.
  async function ensureClientOptions(page: Page) {
    const hasClients = await page
      .waitForFunction(() => (document.querySelector('#dossier-client')?.options?.length ?? 0) > 1, { timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (!hasClients) {
      await page.click('[data-on="close-task-modal"]');
      test.skip();
    }
  }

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

    await ensureClientOptions(page);

    const suffix = Date.now().toString();
    createdTaskTitle = `E2E-${suffix}`;

    await page.selectOption('#dossier-client', { index: 1 });
    await page.fill('#task-title', createdTaskTitle);
    await page.fill('#task-deadline', '2026-12-31');
    await page.click('[data-on="save-task"]');

    await expect(modal).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('#kanban-columns')).toContainText(createdTaskTitle, { timeout: 10_000 });
  });

  test('taak bewerken', async ({ page }) => {
    // Maak eerst een test-taak aan
    await page.click('[data-on="new-dossier"]');
    const modal = page.locator('#task-modal');
    await expect(modal).toBeVisible();

    await ensureClientOptions(page);

    const suffix = Date.now().toString();
    createdTaskTitle = `E2E-${suffix}`;

    await page.selectOption('#dossier-client', { index: 1 });
    await page.fill('#task-title', createdTaskTitle);
    await page.fill('#task-deadline', '2026-12-31');
    await page.click('[data-on="save-task"]');
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // Zoek de E2E-taak en bewerk die
    const e2eCard = page.locator('#kanban-columns .card').filter({ hasText: createdTaskTitle }).first();
    await expect(e2eCard).toBeVisible({ timeout: 10_000 });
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

    await ensureClientOptions(page);

    const suffix = Date.now().toString();
    createdTaskTitle = `E2E-${suffix}`;

    await page.selectOption('#dossier-client', { index: 1 });
    await page.fill('#task-title', createdTaskTitle);
    await page.fill('#task-deadline', '2026-12-31');
    await page.click('[data-on="save-task"]');
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // Verwijder alleen de E2E-taak
    const e2eCard = page.locator('#kanban-columns .card').filter({ hasText: createdTaskTitle }).first();
    await expect(e2eCard).toBeVisible({ timeout: 10_000 });

    await e2eCard.locator('[data-on="delete-task"]').click();

    const confirmDialog = page.locator('kc-confirm');
    await expect(confirmDialog).toBeVisible();

    await confirmDialog.locator('.kc-modal-ok').click();
    await expect(confirmDialog).toBeHidden({ timeout: 5_000 });
    createdTaskTitle = '';
  });

  test('taak verwijderen annuleren', async ({ page }) => {
    // Maak eerst een test-taak aan
    await page.click('[data-on="new-dossier"]');
    const modal = page.locator('#task-modal');
    await expect(modal).toBeVisible();

    await ensureClientOptions(page);

    const suffix = Date.now().toString();
    createdTaskTitle = `E2E-${suffix}`;

    await page.selectOption('#dossier-client', { index: 1 });
    await page.fill('#task-title', createdTaskTitle);
    await page.fill('#task-deadline', '2026-12-31');
    await page.click('[data-on="save-task"]');
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // Annuleer verwijdering
    const e2eCard = page.locator('#kanban-columns .card').filter({ hasText: createdTaskTitle }).first();
    await expect(e2eCard).toBeVisible({ timeout: 10_000 });

    const initialCount = await page.locator('#kanban-columns .card').count();

    await e2eCard.locator('[data-on="delete-task"]').click();

    const confirmDialog = page.locator('kc-confirm');
    await expect(confirmDialog).toBeVisible();

    await confirmDialog.locator('.kc-modal-cancel').click();
    await expect(confirmDialog).toBeHidden({ timeout: 5_000 });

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
