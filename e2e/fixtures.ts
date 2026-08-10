import { type Page, expect } from '@playwright/test';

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

// E2E draait tegen de TEST-database (kantoor_dashboard_test) via de eigen
// Vite/PHP-testserver (scripts/e2e-server.cjs) — nooit tegen de live-DB.
export async function login(page: Page, name = 'admin', password = 'AdminTest1234!') {
  // SSE blokkeren: anders her-rendert refreshAll (SSE tasks_updated/planning_updated van andere tests)
  // lijsten midden in een interactie -> losgekoppelde elementen / modals die blijven hangen.
  await page.route('**/api/sse.php*', route => route.abort());
  await page.goto(BASE_URL);
  await page.waitForSelector('#login-modal', { state: 'visible', timeout: 10_000 });
  await waitForAppReady(page);

  for (let attempt = 0; attempt < 2; attempt++) {
    await page.fill('#login-name', name);
    await page.fill('#login-password', password);
    await page.click('#login-btn');

    const loggedIn = await page
      .waitForSelector('#login-modal', { state: 'hidden', timeout: 6_000 })
      .then(() => true)
      .catch(() => false);

    if (loggedIn) {
      return;
    }

    if (attempt === 1) {
      const loginError = (await page.locator('#login-error').textContent())?.trim();
      throw new Error(loginError ? `Login mislukt: ${loginError}` : 'Login mislukt: login modal bleef zichtbaar.');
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
