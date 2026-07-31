import { test, expect } from '@playwright/test';
import { login, waitForDashboard, BASE_URL } from './fixtures';

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
  });

  test('dashboard is standaard startview', async ({ page }) => {
    await expect(page.locator('#view-dashboard')).toBeVisible();
    const dashboardTab = page.locator('.main-tab[data-mode="dashboard"]');
    await expect(dashboardTab).toHaveClass(/active/);
  });

  test('dashboard panel bevat inhoud', async ({ page }) => {
    const panel = page.locator('#dashboard-panel');
    await expect(panel).toBeVisible();
    const html = await panel.innerHTML();
    expect(html.length).toBeGreaterThan(100);
  });

  test('navigatie naar andere tabs werkt', async ({ page }) => {
    await page.click('.main-tab[data-mode="dossiers"]');
    await expect(page.locator('#view-kanban')).toBeVisible();
    await expect(page.locator('.main-tab[data-mode="dossiers"]')).toHaveClass(/active/);
  });
});
