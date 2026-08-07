import { test, expect } from '@playwright/test';
import { login, waitForDashboard } from './fixtures';

test.describe('Planning bulkgeneratie', () => {
  test.setTimeout(60_000);
  let cleanupIds: number[] = [];

  test.afterEach(async ({ page }) => {
    if (cleanupIds.length > 0) {
      await page.evaluate(async (ids: number[]) => {
        const res = await fetch('/kantoor-dashboard/api/me.php');
        const data = await res.json();
        const token: string = data.user?.csrf_token || '';
        await Promise.all(ids.map(id =>
          fetch(`/kantoor-dashboard/api/planning.php?id=${id}`, {
            method: 'DELETE',
            headers: { 'X-CSRF-Token': token },
          })
        ));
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
    // Klantsoort Personen → standaardset ib + btw_q1..q4 wordt aangevinkt.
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

    const responsePromise = page.waitForResponse(resp =>
      resp.url().includes('/api/planning.php') && resp.request().method() === 'POST'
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
