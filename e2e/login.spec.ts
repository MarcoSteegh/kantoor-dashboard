import { test, expect } from '@playwright/test';
import { login, logout, waitForAppReady, completeMfaStep, BASE_URL } from './fixtures';
import { totpCode, TEST_TOTP_SECRET } from './totp';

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

  test('login als beheerder vereist een 2FA-code', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForSelector('#login-modal', { state: 'visible' });
    await waitForAppReady(page);

    await page.fill('#login-name', 'admin');
    await page.fill('#login-password', 'AdminTest1234!');
    await page.click('#login-btn');

    // Stap 1 (wachtwoord) is voorbij: de 2FA-stap verschijnt. De testbeheerder is
    // al ingeschreven, dus er is geen enroll-scherm met QR-code.
    await page.waitForSelector('#login-mfa', { state: 'visible', timeout: 10_000 });
    await expect(page.locator('#login-mfa-enroll')).toBeHidden();
    await expect(page.locator('#login-mfa-code')).toBeVisible();

    // Zonder code blijft de modal staan.
    await page.click('#login-mfa-btn');
    await expect(page.locator('#login-mfa-error')).toHaveText('Vul de 6-cijferige code in.');

    // Met de code uit het vaste testgeheim lukt de login.
    await completeMfaStep(page, totpCode(TEST_TOTP_SECRET));
    await expect(page.locator('#login-modal')).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('#user-dropdown')).toBeVisible();
  });

  test('login met 2FA-enroll voor een nieuwe beheerder', async ({ page }) => {
    await login(page);
    await expect(page.locator('#login-modal')).toBeHidden();

    // Maak een nieuwe beheerder aan via de API (nog zonder 2FA).
    const name = `mfaadmin${Date.now()}`;
    const password = 'MfaAdmin123!';
    await page.evaluate(async ({ name, password }) => {
      const me = await (await fetch('/kantoor-dashboard/api/me.php')).json();
      const token: string = me.user?.csrf_token || '';
      await fetch('/kantoor-dashboard/api/users.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ name, password, role: 'beheerder' }),
      });
    }, { name, password });

    await logout(page);
    await page.waitForSelector('#login-modal', { state: 'visible' });

    // Eerste login: enroll-stap met QR + zichtbaar geheim.
    await page.fill('#login-name', name);
    await page.fill('#login-password', password);
    await page.click('#login-btn');

    await page.waitForSelector('#login-mfa-enroll', { state: 'visible', timeout: 10_000 });
    const secret = ((await page.locator('#mfa-secret').textContent()) ?? '').trim();
    expect(secret).toMatch(/^[A-Z2-7]+$/);

    // Een foute code toont een foutmelding.
    await page.fill('#login-mfa-code', '000000');
    await page.click('#login-mfa-btn');
    await expect(page.locator('#login-mfa-error')).toBeVisible();

    // De code uit het getoonde geheim activeert de login én schakelt 2FA in.
    await completeMfaStep(page, totpCode(secret));
    await expect(page.locator('#login-modal')).toBeHidden({ timeout: 10_000 });

    // Instellingen tonen dat 2FA nu ingeschakeld is.
    await page.click('#user-dropdown-trigger');
    await page.click('[data-on="open-settings"]');
    await page.waitForSelector('#settings-modal', { state: 'visible' });
    await expect(page.locator('#mfa-settings-status')).toContainText('Ingeschakeld');
    await page.click('[data-on="close-settings"]');

    // Opruimen: nieuwe beheerder verwijderen.
    await page.evaluate(async ({ name }) => {
      const me = await (await fetch('/kantoor-dashboard/api/me.php')).json();
      const token: string = me.user?.csrf_token || '';
      const users = await (await fetch('/kantoor-dashboard/api/users.php')).json();
      const u = (users.data ?? []).find((x: { name: string }) => x.name === name);
      if (u) {
        await fetch(`/kantoor-dashboard/api/users.php?id=${u.id}`, {
          method: 'DELETE',
          headers: { 'X-CSRF-Token': token },
        });
      }
    }, { name });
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
