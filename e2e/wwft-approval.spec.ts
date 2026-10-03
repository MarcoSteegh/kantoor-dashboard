import { test, expect } from '@playwright/test';
import { login, logout } from './fixtures';

const seniorName = 'e2e-senior';
const seniorPassword = 'SeniorE2E1234!';

async function api(
  page: import('@playwright/test').Page,
  method: string,
  endpoint: string,
  body?: Record<string, unknown>,
): Promise<{ status: number; json: Record<string, unknown> }> {
  return page.evaluate(async ({ method, endpoint, body }) => {
    const sessionResponse = await fetch('/kantoor-dashboard/api/me.php', {
      credentials: 'include',
    });
    const session = await sessionResponse.json();
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      headers['X-CSRF-Token'] = session.user.csrf_token;
    }
    const response = await fetch(`/kantoor-dashboard/api/${endpoint}`, {
      method,
      headers,
      credentials: 'include',
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, json: await response.json() };
  }, { method, endpoint, body });
}

test('PEP-maatregel doorloopt seniorbesluit en dossiergoedkeuring in de UI', async ({ page }) => {
  await login(page);
  const stamp = Date.now();
  const clientName = `E2E WWFT ${stamp}`;
  const clientResponse = await api(page, 'POST', 'clients.php', {
    name: clientName,
    client_number: `WWFT-${stamp}`,
    birthdate: '1985-03-14',
  });
  expect(clientResponse.status).toBe(200);
  const clientData = clientResponse.json.data as Record<string, unknown>;
  const clientId = Number(clientData.id);
  const adminId = Number(clientData.created_by ?? 1);

  const createResponse = await api(page, 'POST', 'wwft.php', {
    action: 'create',
    client_id: clientId,
  });
  expect(createResponse.status).toBe(200);
  const dossierId = Number((createResponse.json.data as Record<string, unknown>).id);

  const steps = Array.from({ length: 8 }, (_, index) => ({
    step_number: index + 1,
    status: 'gereed',
    reference_folder: `T${index + 1}`,
  }));
  const stepsResponse = await api(page, 'PUT', `wwft.php?id=${dossierId}`, { steps });
  expect(stepsResponse.status).toBe(200);

  const screeningResponse = await api(page, 'POST', 'wwft.php', {
    action: 'screening_findings',
    dossier_id: dossierId,
    findings: [{
      findingId: `PEP_E2E_${stamp}`,
      type: 'PEP_MATCH',
      status: 'CONFIRMED_MATCH',
      details: 'Playwright fixture',
      screenedAt: new Date().toISOString(),
      screenedBy: adminId,
      source: 'E2E',
    }],
  });
  expect(screeningResponse.status).toBe(200);

  const measuresResponse = await api(page, 'GET', `wwft.php?action=mandatory_measures&dossier_id=${dossierId}`);
  expect(measuresResponse.status).toBe(200);
  const measureList = measuresResponse.json.data as Array<Record<string, unknown>>;
  const pepMeasure = measureList.find(
    (measure) => measure.measureId === 'PEP_ENHANCED_CDD',
  );
  expect(pepMeasure).toBeDefined();
  const completionResponse = await api(page, 'POST', 'wwft.php', {
    action: 'mandatory_measures',
    dossier_id: dossierId,
    measures: [{
      ...pepMeasure,
      completed: true,
      status: 'COMPLETED',
      completedAt: new Date().toISOString(),
      completedBy: adminId,
    }],
  });
  expect(completionResponse.status).toBe(200);

  await page.click('.main-tab[data-mode="wwft"]');
  await page.locator('.wwft-client-link').filter({ hasText: clientName }).click();
  await expect(page.locator('.wwft-senior-approvals')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Goedkeuren als senior' })).toHaveCount(0);

  await logout(page);
  await login(page, seniorName, seniorPassword);
  await page.click('.main-tab[data-mode="wwft"]');
  await page.locator('.wwft-client-link').filter({ hasText: clientName }).click();

  const approvalNote = 'Herkomst middelen en monitoring beoordeeld in E2E.';
  await page.locator('#senior-approval-PEP_ENHANCED_CDD').fill(approvalNote);
  await page.getByRole('button', { name: 'Goedkeuren als senior' }).click();
  await expect(page.locator('.wwft-senior-approval-item')).toContainText(approvalNote);
  await expect(page.locator('.wwft-senior-approval-item')).toContainText('Goedgekeurd door');

  await logout(page);
  await login(page);
  await page.click('.main-tab[data-mode="wwft"]');
  await page.locator('.wwft-client-link').filter({ hasText: clientName }).click();
  await page.locator('#wwft-status').selectOption('goedgekeurd');
  await page.locator('.wwft-save-bar button[type="submit"]').click();
  await expect(page.locator('.wwft-detail-meta')).toContainText('Goedgekeurd');
});
