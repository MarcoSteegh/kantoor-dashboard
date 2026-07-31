import { type Page, expect } from '@playwright/test';

export const BASE_URL = 'http://localhost:5173/kantoor-dashboard/';

export async function login(page: Page, name = 'marco', password = 'Vincent06042005!') {
  await page.goto(BASE_URL);
  await page.waitForSelector('#login-modal', { state: 'visible', timeout: 10_000 });
  await page.fill('#login-name', name);
  await page.fill('#login-password', password);
  await page.click('#login-btn');
  await page.waitForSelector('#login-modal', { state: 'hidden', timeout: 10_000 });
}

export async function logout(page: Page) {
  await page.click('#user-dropdown-trigger');
  await page.click('[data-on="logout"]');
  await page.waitForSelector('#login-modal', { state: 'visible', timeout: 5_000 });
}

export async function waitForDashboard(page: Page) {
  await page.waitForSelector('#view-dashboard', { state: 'visible', timeout: 10_000 });
}
