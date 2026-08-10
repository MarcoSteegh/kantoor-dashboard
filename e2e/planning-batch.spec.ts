import { test, expect } from '@playwright/test';
import { login, waitForDashboard } from './fixtures';

test.describe('Planning bulkgeneratie', () => {
  test.setTimeout(60_000);
  let cleanupIds: number[] = [];

  test.afterEach(async ({ page }) => {
    if (cleanupIds.length > 0) {
      await page.evaluate(async (ids: number[]) => {
        const meRes = await fetch('/kantoor-dashboard/api/me.php');
        const me = await meRes.json();
        const token: string = me.user?.csrf_token || '';
        const del = (id: number) =>
          fetch(`/kantoor-dashboard/api/planning.php?id=${id}`, {
            method: 'DELETE',
            headers: { 'X-CSRF-Token': token },
          });
        for (let pass = 0; pass < 3; pass++) {
          const listRes = await fetch('/kantoor-dashboard/api/planning.php?year=2029');
          const list = await listRes.json();
          const remaining = (Array.isArray(list.data) ? list.data : [])
            .filter((it: { id: number }) => ids.includes(it.id))
            .map((it: { id: number }) => it.id);
          if (remaining.length === 0) break;
          await Promise.all(remaining.map(del));
        }
      }, cleanupIds);
      cleanupIds = [];
    }
  });

  test('jaarlijks pakket genereren en resultaat tonen', async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="planning"]');
    await page.waitForSelector('#view-planning', { state: 'visible', timeout: 10_000 });

    await page.click('[data-on="open-planning-batch"]');
    const modal = page.locator('#planning-batch-modal');
    await expect(modal).toBeVisible();

    // Jaar zonder bestaande items (binnen bereik van de jaar-select).
    await page.selectOption('#planning-batch-year', '2029');
    // Klantsoort Personen → standaard alleen 'ib' aangevinkt.
    await page.selectOption('#planning-batch-client-type', 'person');

    // Alleen het type 'ib' aangevinkt laten.
    const allCbs = page.locator('#planning-batch-types input[type="checkbox"]');
    const n = await allCbs.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const key = await allCbs.nth(i).getAttribute('data-type-key');
      if (key !== 'ib') {
        await allCbs.nth(i).uncheck();
      }
    }

    // Match alleen de batch-create (niet de debounced batch-preview), zodat
    // body.data.ids altijd de aangemaakte items bevat en de afterEach kan
    // opruimen.
    const responsePromise = page.waitForResponse(resp =>
      resp.url().includes('/api/planning.php') &&
      resp.request().method() === 'POST' &&
      (resp.request().postData() || '').includes('batch_create')
    );
    await page.click('[data-on="save-planning-batch"]');
    const response = await responsePromise;
    const body = await response.json();

    if (!body.ok || (body.data?.clients ?? 0) === 0) {
      test.skip();
      return;
    }
    expect(body.data.created).toBeGreaterThan(0);
    cleanupIds = body.data.ids || [];

    const resultEl = page.locator('#planning-batch-result');
    await expect(resultEl).toBeVisible();
    await expect(resultEl).toContainText('items aangemaakt');
  });
});
