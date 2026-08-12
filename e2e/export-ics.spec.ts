import { test, expect } from '@playwright/test';
import { login, waitForDashboard } from './fixtures';
import type { Page } from '@playwright/test';
import * as fs from 'node:fs';

async function openPlanning(page: Page): Promise<void> {
  await login(page);
  await waitForDashboard(page);
  await page.click('.main-tab[data-mode="planning"]');
  await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });
}

/** Maakt een unieke E2E-testklant aan via de API, los van productiedata. */
async function createE2EClient(page: Page): Promise<{ clientId: number; name: string }> {
  const name = `E2E ICS ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`;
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

/** Maakt een planningitem via de UI-modal voor de testklant en geeft id + type-label terug. */
async function createPlanningViaModal(page: Page, clientId: number): Promise<{ itemId: number; typeLabel: string }> {
  await page.waitForFunction((id) => {
    const sel = document.querySelector<HTMLSelectElement>('#planning-filter-client');
    return sel != null && Array.from(sel.options).some(o => o.value === String(id));
  }, clientId, { timeout: 15_000 });

  await page.click('[data-on="add-planning"]');
  const modal = page.locator('#planning-modal');
  await expect(modal).toBeVisible();

  await page.selectOption('#planning-client', String(clientId));
  await page.fill('#planning-deadline', '2026-12-31');
  await page.fill('#planning-notes', 'Gegevens aanleveren; controleer dossiermap.');
  const typeLabel = (await page.locator('#planning-type option:checked').textContent())?.trim() || '';

  const responsePromise = page.waitForResponse(resp =>
    resp.url().includes('/api/planning.php') && resp.request().method() === 'POST'
  );
  await page.click('[data-on="save-planning"]');
  const response = await responsePromise;
  const body = await response.json();
  await expect(modal).toBeHidden({ timeout: 10_000 });
  if (!body.ok) throw new Error(body.error || 'Planningitem aanmaken mislukt.');
  return { itemId: body.data.id as number, typeLabel };
}

test.describe('Agenda-export (.ics)', () => {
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

  test('Agenda-knop exporteert een geldige .ics met de planning-deadlines', async ({ page }) => {
    const { clientId, name } = await createE2EClient(page);
    cleanupClientId = clientId;
    await page.reload();
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });

    const { itemId, typeLabel } = await createPlanningViaModal(page, clientId);
    cleanupItemIds.push(itemId);

    // Wacht tot het nieuwe item daadwerkelijk in de (gefilterde) weergave staat;
    // de export leest uit store.planningItems die na het opslaan asynchroon verversen.
    const card = page.locator('.p-card').filter({ hasText: name });
    await expect(card).toBeVisible({ timeout: 10_000 });

    const btn = page.locator('[data-on="export-planning-ics"]');
    await expect(btn).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await btn.click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe(`agenda-planning-${new Date().getFullYear()}.ics`);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const content = fs.readFileSync(filePath!, 'utf8');

    // Geldige VCALENDAR-structuur.
    expect(content.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(content.includes('END:VCALENDAR')).toBe(true);
    expect(content.includes('DTSTART;VALUE=DATE:20261231')).toBe(true);

    // Het zojuist aangemaakte item zit erin: UID, summary (type + klant), notities en status.
    expect(content).toContain(`UID:planning-${itemId}@fisc-account.nl`);
    expect(content).toContain(`SUMMARY:${typeLabel} – ${name}`);
    expect(content).toContain('DESCRIPTION:Gegevens aanleveren\\; controleer dossiermap.');
    expect(content).toContain('STATUS:CONFIRMED');
  });
});
