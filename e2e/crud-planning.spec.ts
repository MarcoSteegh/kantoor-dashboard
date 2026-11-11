import { test, expect } from '@playwright/test';
import { login, waitForDashboard } from './fixtures';
import type { Page } from '@playwright/test';

async function openPlanning(page: Page): Promise<void> {
  await login(page);
  await waitForDashboard(page);
  await page.click('.main-tab[data-mode="planning"]');
  await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });
}

/** Maakt een unieke E2E-testklant aan via de API, los van productiedata. */
async function createE2EClient(page: Page): Promise<{ clientId: number; name: string }> {
  const name = `E2E ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`;
  const result = await page.evaluate(async (clientName) => {
    const me = await (await fetch('/kantoor-dashboard/api/me.php')).json();
    const token: string = me.user?.csrf_token || '';
    const res = await fetch('/kantoor-dashboard/api/clients.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: JSON.stringify({ name: clientName, force: true }),
    });
    const body = await res.json();
    return { clientId: (body.data && body.data.id) || 0 };
  }, name);
  if (!result.clientId) throw new Error('E2E-testklant kon niet worden aangemaakt.');
  return { clientId: result.clientId, name };
}

/** Opent de planningmodal, vult een nieuw item voor de testklant in en slaat op. */
async function createPlanningViaModal(page: Page, clientId: number): Promise<number> {
  // refreshAll na reload kan nog lopen. De modaldropdown wordt maar éénmalig bij het openen gebouwd,
  // dus wacht eerst tot de testklant in de reactieve "Filter op klant"-dropdown verschijnt
  // (die wordt bij elke refreshViews opnieuw gevuld vanuit store.planningClients).
  await page.waitForFunction((id) => {
    const sel = document.querySelector<HTMLSelectElement>('#planning-filter-client');
    return sel != null && Array.from(sel.options).some(o => o.value === String(id));
  }, clientId, { timeout: 15_000 });

  await page.click('[data-on="add-planning"]');
  const modal = page.locator('#planning-modal');
  await expect(modal).toBeVisible();

  const clientSelect = page.locator('#planning-client');
  await clientSelect.waitFor({ state: 'attached' });
  await page.selectOption('#planning-client', String(clientId));
  await page.fill('#planning-deadline', '2026-12-31');

  const responsePromise = page.waitForResponse(resp =>
    resp.url().includes('/api/planning.php') && resp.request().method() === 'POST'
  );
  await page.click('[data-on="save-planning"]');
  const response = await responsePromise;
  const body = await response.json();
  await expect(modal).toBeHidden({ timeout: 10_000 });
  if (!body.ok) throw new Error(body.error || 'Planningitem aanmaken mislukt.');
  return body.id as number;
}

test.describe('Planning CRUD', () => {
  let cleanupItemIds: number[] = [];
  let cleanupClientId: number | null = null;

  test.beforeEach(async ({ page }) => {
    cleanupItemIds = [];
    cleanupClientId = null;
    await openPlanning(page);
  });

  test.afterEach(async ({ page }) => {
    await page.evaluate(async ({ itemIds, clientId }) => {
      const me = await (await fetch('/kantoor-dashboard/api/me.php')).json();
      const token: string = me.user?.csrf_token || '';
      const opts = { method: 'DELETE', headers: { 'X-CSRF-Token': token } };
      for (const id of itemIds) {
        await fetch(`/kantoor-dashboard/api/planning.php?id=${id}`, opts);
      }
      if (clientId) {
        await fetch(`/kantoor-dashboard/api/clients.php?id=${clientId}`, opts);
      }
    }, { itemIds: cleanupItemIds, clientId: cleanupClientId });
    cleanupItemIds = [];
    cleanupClientId = null;
  });

  test('nieuw planning item aanmaken', async ({ page }) => {
    const { clientId } = await createE2EClient(page);
    cleanupClientId = clientId;
    await page.reload();
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });

    const itemId = await createPlanningViaModal(page, clientId);
    cleanupItemIds.push(itemId);
  });

  test('planning item bewerken', async ({ page }) => {
    const { clientId, name } = await createE2EClient(page);
    cleanupClientId = clientId;
    await page.reload();
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });

    const itemId = await createPlanningViaModal(page, clientId);
    cleanupItemIds.push(itemId);

    const card = page.locator('.p-card').filter({ hasText: name });
    await expect(card).toBeVisible();
    await card.locator('[data-on="edit-planning"]').click();
    await expect(page.locator('#planning-modal')).toBeVisible();

    await page.fill('#planning-notes', 'Bijgewerkt via E2E test');
    await page.click('[data-on="save-planning"]');
    await expect(page.locator('#planning-modal')).toBeHidden({ timeout: 10_000 });
  });

  test('planning item verwijderen met bevestiging', async ({ page }) => {
    const { clientId, name } = await createE2EClient(page);
    cleanupClientId = clientId;
    await page.reload();
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });

    const itemId = await createPlanningViaModal(page, clientId);
    cleanupItemIds.push(itemId);

    const card = page.locator('.p-card').filter({ hasText: name });
    await expect(card).toBeVisible();
    await card.locator('[data-on="delete-planning"]').click();

    const confirmDialog = page.locator('kc-confirm');
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.locator('.kc-modal-ok').click();
    await expect(confirmDialog).toBeHidden({ timeout: 5_000 });
    cleanupItemIds = [];
  });

  test('planning item verwijderen annuleren', async ({ page }) => {
    const { clientId, name } = await createE2EClient(page);
    cleanupClientId = clientId;
    await page.reload();
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });

    const itemId = await createPlanningViaModal(page, clientId);
    cleanupItemIds.push(itemId);

    const card = page.locator('.p-card').filter({ hasText: name });
    await expect(card).toBeVisible();
    await card.locator('[data-on="delete-planning"]').click();

    const confirmDialog = page.locator('kc-confirm');
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.locator('.kc-modal-cancel').click();
    await expect(confirmDialog).toBeHidden({ timeout: 5_000 });
    await expect(card).toBeVisible();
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
