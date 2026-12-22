import { type Page, expect } from '@playwright/test';
import { totpCode, TEST_TOTP_SECRET } from './totp';

export const BASE_URL = 'http://localhost:5174/kantoor-dashboard/';

export async function waitForAppReady(page: Page) {
  // De login-modal is statisch display:flex in de HTML, dus "modal zichtbaar" is géén signaal dat
  // de app gereed is. checkAuth() draait als laatste stap van init() (ná het bevestigen van de
  // click-delegatie) en verbergt dan #loading -> dat is een betrouwbaar readiness-signaal.
  await page.waitForFunction(() => {
    const el = document.getElementById('loading');
    return !el || el.classList.contains('hidden');
  }, { timeout: 10_000 });
}

/**
 * Doorloop de 2FA-stap in de login-modal met een gegeven code.
 * De modal verdwijnt pas als de MFA-commit gelukt is (login-stap 2).
 */
export async function completeMfaStep(page: Page, code: string) {
  await page.fill('#login-mfa-code', code);
  await page.click('#login-mfa-btn');
}

// E2E draait tegen de TEST-database (kantoor_dashboard_test) via de eigen
// Vite/PHP-testserver (scripts/e2e-server.cjs) — nooit tegen de live-DB.
export async function login(page: Page, name = 'admin', password = 'AdminTest1234!') {
  // SSE blokkeren: anders her-rendert refreshAll (SSE tasks_updated/planning_updated van andere tests)
  // lijsten midden in een interactie -> losgekoppelde elementen / modals die blijven hangen.
  await page.route('**/api/sse.php*', route => route.abort());
  await page.goto(BASE_URL);
  await page.waitForSelector('#login-modal', { state: 'visible', timeout: 10_000 });
  await waitForAppReady(page);

  for (let attempt = 0; attempt < 3; attempt++) {
    await page.fill('#login-name', name);
    await page.fill('#login-password', password);
    await page.click('#login-btn');

    // Ingeschreven testgebruikers doorlopen na stap 1 de 2FA-stap. De code wordt
    // uit het vaste testgeheim berekend (beheerder vooraf ingeschreven door setup).
    const mfaShown = await page
      .waitForSelector('#login-mfa', { state: 'visible', timeout: 6_000 })
      .then(() => true)
      .catch(() => false);
    if (mfaShown) {
      await completeMfaStep(page, totpCode(TEST_TOTP_SECRET));
    }

    const loggedIn = await page
      .waitForSelector('#login-modal', { state: 'hidden', timeout: 6_000 })
      .then(() => true)
      .catch(() => false);

    if (loggedIn) {
      return;
    }

    if (attempt === 2) {
      const loginError = (await page.locator('#login-error').textContent())?.trim();
      const mfaError = (await page.locator('#login-mfa-error').textContent())?.trim();
      throw new Error(loginError || mfaError || 'Login mislukt: login modal bleef zichtbaar.');
    }
  }
}

export async function logout(page: Page) {
  await page.click('#user-dropdown-trigger');
  await page.click('[data-on="logout"]');
  await page.waitForSelector('#login-modal', { state: 'visible', timeout: 5_000 });
}

export async function waitForDashboard(page: Page) {
  await page.waitForSelector('#view-dashboard', { state: 'visible', timeout: 10_000 });
}
