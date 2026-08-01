import { test, expect } from '@playwright/test';
import { login, waitForDashboard, BASE_URL } from './fixtures';

const TEST_PREFIX = 'E2E-';

test.describe('Credentials CRUD', () => {
  let createdSiteName = '';

  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await page.click('.main-tab[data-mode="credentials"]');
    await page.waitForSelector('#view-credentials', { state: 'visible', timeout: 10_000 });
  });

  test.afterEach(async ({ page }) => {
    // Opruimen: verwijder alleen E2E-testdata via API
    if (createdSiteName) {
      await page.evaluate(async (siteName) => {
        const res = await fetch('/kantoor-dashboard/api/credentials.php?action=list');
        const json = await res.json();
        if (!json.ok || !json.data) return;
        for (const cred of json.data) {
          if (cred.site_name && cred.site_name.startsWith('E2E-')) {
            await fetch(`/kantoor-dashboard/api/credentials.php?id=${cred.id}`, { method: 'DELETE' });
          }
        }
      }, createdSiteName);
      createdSiteName = '';
    }
  });

  test('nieuwe credential aanmaken', async ({ page }) => {
    await page.click('[data-on="add-credential"]');
    const modal = page.locator('#credential-modal');
    await expect(modal).toBeVisible();

    const suffix = Date.now().toString();
    createdSiteName = `E2E-${suffix}`;

    await page.fill('#credential-site-name', createdSiteName);
    await page.fill('#credential-username', `testuser_${suffix}`);
    await page.fill('#credential-password', 'testpass123');

    const response = page.waitForResponse(resp => resp.url().includes('/api/credentials.php') && resp.request().method() === 'POST');
    await page.click('[data-on="save-credential"]');
    await response;

    await expect(modal).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('#view-credentials')).toContainText(createdSiteName);
  });

  test('credential bewerken', async ({ page }) => {
    // Maak eerst een test-credential aan
    const suffix = Date.now().toString();
    createdSiteName = `E2E-edit-${suffix}`;

    await page.click('[data-on="add-credential"]');
    const modal = page.locator('#credential-modal');
    await expect(modal).toBeVisible();

    await page.fill('#credential-site-name', createdSiteName);
    await page.fill('#credential-username', `testuser_${suffix}`);
    await page.fill('#credential-password', 'testpass123');

    const createResponse = page.waitForResponse(resp => resp.url().includes('/api/credentials.php') && resp.request().method() === 'POST');
    await page.click('[data-on="save-credential"]');
    await createResponse;
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // Zoek de E2E-credential en bewerk die
    const e2eCard = page.locator('.credentials-card').filter({ hasText: createdSiteName }).first();
    await expect(e2eCard).toBeVisible({ timeout: 5_000 });
    await e2eCard.locator('[data-on="edit-credential"]').click();
    await expect(modal).toBeVisible();

    await page.fill('#credential-notes', 'Bijgewerkt via E2E test');
    await page.click('[data-on="save-credential"]');

    await expect(modal).toBeHidden({ timeout: 10_000 });
  });

  test('credential verwijderen bevestiging', async ({ page }) => {
    // Maak eerst een test-credential aan
    const suffix = Date.now().toString();
    createdSiteName = `E2E-del-${suffix}`;

    await page.click('[data-on="add-credential"]');
    const modal = page.locator('#credential-modal');
    await expect(modal).toBeVisible();

    await page.fill('#credential-site-name', createdSiteName);
    await page.fill('#credential-username', `testuser_${suffix}`);
    await page.fill('#credential-password', 'testpass123');

    const createResponse = page.waitForResponse(resp => resp.url().includes('/api/credentials.php') && resp.request().method() === 'POST');
    await page.click('[data-on="save-credential"]');
    await createResponse;
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // Verwijder alleen de E2E-credential
    const e2eCard = page.locator('.credentials-card').filter({ hasText: createdSiteName }).first();
    await expect(e2eCard).toBeVisible({ timeout: 5_000 });

    page.on('dialog', dialog => dialog.accept());
    await e2eCard.locator('[data-on="delete-credential"]').click();
    await page.waitForTimeout(1000);
    createdSiteName = ''; // al opgeruimd
  });

  test('credential modal sluiten met Escape', async ({ page }) => {
    await page.click('[data-on="add-credential"]');
    const modal = page.locator('#credential-modal');
    await expect(modal).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
  });

  test('credential modal sluiten met Annuleren', async ({ page }) => {
    await page.click('[data-on="add-credential"]');
    const modal = page.locator('#credential-modal');
    await expect(modal).toBeVisible();

    await page.click('[data-on="close-credential-modal"]');
    await expect(modal).toBeHidden();
  });

  test('zoekbalk filtert credentials', async ({ page }) => {
    const search = page.locator('#credentials-search');
    await expect(search).toBeVisible();

    await search.fill('nonexistent12345');
    await page.waitForTimeout(300);

    const cards = page.locator('.credentials-card');
    const count = await cards.count();
    expect(count).toBe(0);
  });
});
