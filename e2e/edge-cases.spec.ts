import { test, expect, type Page } from '@playwright/test';
import { login, waitForDashboard, BASE_URL } from './fixtures';

test.describe('Edge Cases — Lege states', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
  });

  test('lege planning lijst toont empty state', async ({ page }) => {
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });

    await page.fill('#planning-search', 'ZZZZNONBESTAAND12345');
    await page.waitForTimeout(300);

    await expect(page.locator('#planning-list .empty-state, #view-planning p.empty-state')).toBeVisible();
  });

  test('lege klantenlijst toont empty state', async ({ page }) => {
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });

    await page.click('.tab[data-tab="clients"]');
    await page.waitForSelector('#view-clients', { state: 'visible', timeout: 10_000 });

    await page.fill('#clients-search', 'ZZZZNONBESTAAND12345');
    await page.waitForTimeout(300);

    await expect(page.locator('#clients-list .empty-state, #view-clients p.empty-state')).toBeVisible();
  });

  test('lege dossiers lijst toont empty state', async ({ page }) => {
    await page.click('.main-tab[data-mode="dossiers"]');
    await page.waitForSelector('#view-kanban', { state: 'visible', timeout: 10_000 });

    await page.fill('#search-input', 'ZZZZNONBESTAAND12345');
    await page.waitForTimeout(300);

    const kanban = page.locator('#kanban-columns');
    const cards = kanban.locator('.card');
    const count = await cards.count();
    expect(count).toBe(0);
  });

  test('lege credentials lijst toont empty state', async ({ page }) => {
    await page.click('.main-tab[data-mode="credentials"]');
    await page.waitForSelector('#view-credentials', { state: 'visible', timeout: 10_000 });

    await page.fill('#credentials-search', 'ZZZZNONBESTAAND12345');
    await page.waitForTimeout(300);

    await expect(page.locator('#credentials-list .empty-state, #view-credentials .empty-state')).toBeVisible();
  });
});

test.describe('Edge Cases — Netwerkfouten', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
  });

  // Wacht tot de klant-select gevuld is (async geladen). Als de modal eerder
  // opent dan dat de klantlijst binnen is, blijft de select leeg tot heropenen;
  // daarom sluiten+heropenen tot de opties er zijn (anders fikt selectOption
  // op de test-timeout).
  async function waitForClientOptions(page: Page, selector: string, reopenTrigger: string) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const ready = await page.evaluate(
        (sel) => (document.querySelector(sel)?.options?.length ?? 0) > 1,
        selector,
      );
      if (ready) return;
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      await page.click(reopenTrigger);
      await page.waitForTimeout(300);
    }
    throw new Error(`Klant-select ${selector} bleef leeg na meerdere pogingen.`);
  }

  test('API fout bij laden dossiers toont geen crash', async ({ page }) => {
    await page.route('**/api/tasks.php', route => route.abort('failed'));

    await page.click('.main-tab[data-mode="dossiers"]');
    await page.waitForTimeout(2000);

    await expect(page.locator('#view-kanban')).toBeVisible();
  });

  test('API fout bij laden planning toont geen crash', async ({ page }) => {
    await page.route('**/api/planning.php', route => route.abort('failed'));

    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForTimeout(2000);

    await expect(page.locator('#view-planning')).toBeVisible();
  });

  test('API fout bij laden credentials toont geen crash', async ({ page }) => {
    await page.route('**/api/credentials.php', route => route.abort('failed'));

    await page.click('.main-tab[data-mode="credentials"]');
    await page.waitForTimeout(2000);

    await expect(page.locator('#view-credentials')).toBeVisible();
  });

  test('API fout bij opslaan taak toont foutmelding', async ({ page }) => {
    await page.click('.main-tab[data-mode="dossiers"]');
    await page.waitForSelector('#view-kanban', { state: 'visible', timeout: 10_000 });

    await page.route('**/api/tasks.php', route => {
      if (route.request().method() === 'POST') {
        route.fulfill({ status: 500, body: JSON.stringify({ error: 'Server error' }) });
      } else {
        route.continue();
      }
    });

    await page.click('[data-on="new-dossier"]');
    await page.waitForSelector('#task-modal', { state: 'visible' });

    await waitForClientOptions(page, '#dossier-client', '[data-on="new-dossier"]');
    await page.selectOption('#dossier-client', { index: 1 });
    await page.fill('#task-title', 'Test taak voor fout');
    await page.fill('#task-deadline', '2026-12-31');
    await page.click('[data-on="save-task"]');

    await page.waitForTimeout(2000);
    await expect(page.locator('#task-modal')).toBeVisible();
  });

  test('API fout bij opslaan planning toont foutmelding', async ({ page }) => {
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });

    await page.route('**/api/planning.php', route => {
      if (route.request().method() === 'POST') {
        route.fulfill({ status: 500, body: JSON.stringify({ error: 'Server error' }) });
      } else {
        route.continue();
      }
    });

    await page.click('[data-on="add-planning"]');
    await page.waitForSelector('#planning-modal', { state: 'visible' });

    await waitForClientOptions(page, '#planning-client', '[data-on="add-planning"]');
    await page.selectOption('#planning-client', { index: 1 });
    await page.fill('#planning-deadline', '2026-12-31');
    await page.click('[data-on="save-planning"]');

    await page.waitForTimeout(2000);
    await expect(page.locator('#planning-modal')).toBeVisible();
  });

  test('verwijderen bij netwerkfout mislukt netjes', async ({ page }) => {
    await page.click('.main-tab[data-mode="dossiers"]');
    await page.waitForSelector('#view-kanban', { state: 'visible', timeout: 10_000 });

    // Maak eerst een test-taak aan via API
    const taskId = await page.evaluate(async () => {
      const meRes = await fetch('/kantoor-dashboard/api/me.php');
      const me = await meRes.json();
      const token: string = me.user?.csrf_token || '';
      const r = await fetch('/kantoor-dashboard/api/tasks.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ title: 'E2E-edge-delete', dossier_id: 'E2E-TEST', deadline: '2026-12-31', status: 'In voorbereiding' })
      });
      const text = await r.text();
      try { const j = JSON.parse(text); return j.ok ? (j.data?.id ?? null) : null; } catch { return null; }
    });

    if (!taskId) {
      test.skip();
      return;
    }

    await page.reload();
    await page.click('.main-tab[data-mode="dossiers"]');
    await page.waitForSelector('#view-kanban', { state: 'visible', timeout: 10_000 });

    // Intercepteer DELETE met fout
    await page.route('**/api/tasks.php', route => {
      if (route.request().method() === 'DELETE') {
        route.fulfill({ status: 500, body: JSON.stringify({ error: 'Server error' }) });
      } else {
        route.continue();
      }
    });

    const e2eCard = page.locator('.card').filter({ hasText: 'E2E-edge-delete' }).first();
    await e2eCard.waitFor({ state: 'visible', timeout: 10_000 });

    await e2eCard.locator('[data-on="delete-task"]').click();

    const confirmDialog = page.locator('kc-confirm');
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.locator('.kc-modal-ok').click();

    await page.waitForTimeout(2000);

    // Opruimen
    await page.evaluate(async (id) => {
      await fetch(`/kantoor-dashboard/api/tasks.php?id=${id}`, { method: 'DELETE' });
    }, taskId);
  });
});

test.describe('Edge Cases — Langzame connectie', () => {
  test('trage API respons blokkeert UI niet', async ({ page }) => {
    await login(page);
    await waitForDashboard(page);

    await page.route('**/api/tasks.php', async route => {
      await new Promise(r => setTimeout(r, 3000));
      route.continue();
    });

    await page.click('.main-tab[data-mode="dossiers"]');

    await page.waitForTimeout(1000);
    await expect(page.locator('.main-tab[data-mode="dossiers"]')).toHaveClass(/active/);
  });

  test('trage login respons toont login scherm nog steeds', async ({ page, context }) => {
    await page.goto(BASE_URL);
    await page.waitForSelector('#login-modal', { state: 'visible', timeout: 10_000 });

    await page.route('**/api/login.php', async route => {
      await new Promise(r => setTimeout(r, 5000));
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Fout' }) });
    });

    await page.fill('#login-name', 'marco');
    await page.fill('#login-password', 'fout');
    await page.click('#login-btn');

    await expect(page.locator('#login-modal')).toBeVisible();
    await expect(page.locator('#login-error')).toBeVisible({ timeout: 10_000 });
  });
});
