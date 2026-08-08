import { test, expect } from '@playwright/test';
import { login, logout, waitForAppReady, BASE_URL } from './fixtures';

test.describe('Login en Logout', () => {
  test('toont inlogscherm bij eerste bezoek', async ({ page }) => {
    await page.goto(BASE_URL);
    const modal = page.locator('#login-modal');
    await expect(modal).toBeVisible();
    await expect(page.locator('#login-title')).toHaveText('Inloggen');
    await expect(page.locator('#login-name')).toBeVisible();
    await expect(page.locator('#login-password')).toBeVisible();
  });

  test('login met geldige gegevens', async ({ page }) => {
    await login(page);
    await expect(page.locator('#login-modal')).toBeHidden();
    await expect(page.locator('#user-dropdown')).toBeVisible();
  });

  test('login met ongeldige gegevens toont foutmelding', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForSelector('#login-modal', { state: 'visible' });
    // Wacht tot init klaar is, anders klikt de test vóór de click-delegatie -> native form-submit
    // (GET /?) i.p.v. de JS-login() en verschijnt er nooit een foutmelding.
    await waitForAppReady(page);
    await page.fill('#login-name', 'marco');
    await page.fill('#login-password', 'foutwoord');
    await page.click('#login-btn');
    await page.waitForSelector('#login-error', { state: 'visible', timeout: 10_000 });
    const error = page.locator('#login-error');
    await expect(error).not.toHaveText('');
  });

  test('logout toont inlogscherm', async ({ page }) => {
    await login(page);
    await logout(page);
    await expect(page.locator('#login-modal')).toBeVisible();
  });
});
