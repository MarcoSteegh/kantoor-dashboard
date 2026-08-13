import { test, expect, type Page } from '@playwright/test';
import { login, BASE_URL } from './fixtures';

async function openHealth(page: Page) {
  await page.click('#health-toggle');
  await page.waitForSelector('#health-modal', { state: 'visible', timeout: 10_000 });
  await page.waitForSelector('#health-error-rows', { state: 'visible', timeout: 10_000 });
}

async function closeHealth(page: Page) {
  await page.click('#health-modal [data-on="close-health-modal"]');
  await page.waitForSelector('#health-modal', { state: 'hidden', timeout: 5_000 });
}

async function metricValue(page: Page, label: string): Promise<number> {
  const strong = page.locator('.metric', { hasText: label }).locator('strong');
  await expect(strong).toBeVisible();
  const text = (await strong.textContent())?.trim() ?? '';
  const value = Number.parseInt(text, 10);
  if (Number.isNaN(value)) throw new Error(`Geen getal in metriek "${label}": "${text}"`);
  return value;
}

test.describe('Status (healthcheck)', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('status-knop zichtbaar voor beheerder en modal toont kernkaarten', async ({ page }) => {
    await expect(page.locator('#health-toggle')).toBeVisible();

    await openHealth(page);
    await expect(page.locator('#health-title')).toHaveText('Status');

    for (const label of ['Fouten (24u)', 'Fouten (7d)', 'Actieve sessies', 'Modulebezoeken (7d)', 'API-verzoeken (24u)']) {
      await expect(page.locator('.metric', { hasText: label })).toBeVisible();
    }
    await expect(page.locator('.dash-card h3', { hasText: 'Systeem' })).toBeVisible();
    await expect(page.locator('.dash-card h3', { hasText: 'Gebruik (7d)' })).toBeVisible();
    await expect(page.locator('.dash-card h3', { hasText: 'Verzoeken (1d)' })).toBeVisible();
    await expect(page.locator('.health-kv', { hasText: 'bereikbaar' })).toBeVisible();
    await expect(page.locator('#health-error-filter')).toBeVisible();
    // Request-logging: na inloggen zijn er zeker API-verzoeken vastgelegd.
    expect(await metricValue(page, 'API-verzoeken (24u)')).toBeGreaterThan(0);
    await expect(page.locator('#health-request-rows tr').first()).toBeVisible();

    await closeHealth(page);
    await expect(page.locator('#health-modal')).toBeHidden();
  });

  test('drempel-alerting-sectie rendert en is consistent met de API', async ({ page }) => {
    // API-contract: alerts-array aanwezig.
    const health = await (await page.request.get(BASE_URL + 'api/health.php')).json();
    const alerts: unknown[] = health?.data?.alerts ?? null;
    expect(Array.isArray(alerts)).toBe(true);

    await openHealth(page);
    const container = page.locator('.health-alerts');
    await expect(container).toBeVisible();

    // Tolerantie: gezonde omgeving toont "Geen waarschuwingen.", anders
    // kaarten met severity/code/title/detail (ook in de DOM aanwezig).
    if (alerts!.length === 0) {
      await expect(container).toHaveText(/Geen waarschuwingen\./);
    } else {
      await expect(container.locator('.health-alert').first()).toBeVisible();
      for (const alert of alerts! as { code: string; title: string; detail: string }[]) {
        await expect(container.locator('.health-alert', { hasText: alert.title })).toBeVisible();
      }
    }
    await closeHealth(page);
  });

  test('actieve sessies teller is na inloggen minimaal 1', async ({ page }) => {
    await openHealth(page);
    expect(await metricValue(page, 'Actieve sessies')).toBeGreaterThanOrEqual(1);
    await closeHealth(page);
  });

  test('back-upstatus-kaart rendert en is consistent met de API', async ({ page }) => {
    const health = await (await page.request.get(BASE_URL + 'api/health.php')).json();
    const backup = health?.data?.backup ?? null;
    expect(backup).not.toBeNull();
    expect(typeof backup.exists).toBe('boolean');
    expect(Array.isArray(backup.restore)).toBe(false);

    await openHealth(page);
    await expect(page.locator('.dash-card h3', { hasText: 'Back-ups' })).toBeVisible();
    const card = page.locator('.dash-card', { hasText: 'Laatste back-up' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Status');
    await closeHealth(page);
  });

  test('modulebezoeken stijgen na een tab-wissel', async ({ page }) => {
    await openHealth(page);
    const before = await metricValue(page, 'Modulebezoeken (7d)');
    await closeHealth(page);

    const posted = page.waitForResponse(r => r.url().includes('/api/usage.php') && r.request().method() === 'POST');
    await page.click('.main-tab[data-mode="dossiers"]');
    await posted;

    await openHealth(page);
    const after = await metricValue(page, 'Modulebezoeken (7d)');
    expect(after).toBeGreaterThanOrEqual(before + 1);
    await closeHealth(page);
  });

  test('fouten als opgelost markeren, filteren en heropenen', async ({ page }) => {
    // Seed: een ongeldige JSON-body wordt door apiRequest.php afgewezen én
    // vastgelegd via logAppError() (vóór de CSRF-check, dus geen token nodig).
    // Via page.evaluate i.p.v. page.request: dat stuurt de body gegarandeerd
    // als rauwe tekst (dezelfde code-pad als de app zelf).
    const seed = `e2e ongeldige json ${Date.now()}`;
    const seedStatus = await page.evaluate(async (body) => {
      const r = await fetch('/kantoor-dashboard/api/health.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      return r.status;
    }, seed);
    expect(seedStatus).toBe(400);

    // De nieuwe foutmelding is de nieuwste; bepaal zijn id via de health-API.
    const health = await (await page.request.get(BASE_URL + 'api/health.php')).json();
    const recent: { id: number; message: string }[] = health?.data?.errors?.recent ?? [];
    const seeded = recent.find(e => String(e.message).startsWith('Ongeldige JSON in request body'));
    expect(seeded).toBeDefined();
    const id = seeded!.id;

    await openHealth(page);
    const row = page.locator(`#health-error-rows tr[data-error-id="${id}"]`);
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute('data-resolved', '0');
    await expect(row.locator('.badge')).toHaveText('Open');

    // Markeer als opgelost via de UI-knop.
    await row.locator('[data-error-action="resolve"]').click();
    await expect(row).toHaveAttribute('data-resolved', '1', { timeout: 10_000 });
    await expect(row.locator('.badge')).toHaveText('Opgelost');

    // Filter werkt: "Opgelost" toont de rij, "Openstaand" verbergt hem.
    await page.selectOption('#health-error-filter', 'resolved');
    await expect(row).toBeVisible();
    await page.selectOption('#health-error-filter', 'open');
    await expect(row).toBeHidden();
    await page.selectOption('#health-error-filter', 'all');

    // Heropenen zet de rij terug naar "Open".
    await row.locator('[data-error-action="reopen"]').click();
    await expect(row).toHaveAttribute('data-resolved', '0', { timeout: 10_000 });
    await expect(row.locator('.badge')).toHaveText('Open');

    await closeHealth(page);
  });
});
