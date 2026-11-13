import { test, expect } from '@playwright/test';
import { login, waitForDashboard } from './fixtures';

test('debug trace task delete', async ({ page }) => {
  await login(page);
  await waitForDashboard(page);
  
  // Log where we are
  const url = page.url();
  console.log('DEBUG: URL after login:', url);
  const heading = await page.locator('h1').textContent().catch(() => 'no h1');
  console.log('DEBUG: heading after login:', heading);
  
  // Click dossiers tab
  await page.click('.main-tab[data-mode="dossiers"]');
  await page.waitForSelector('#view-kanban', { state: 'visible', timeout: 10000 });
  
  const heading2 = await page.locator('h1').textContent().catch(() => 'no h1');
  console.log('DEBUG: heading after dossiers click:', heading2);
  
  // Click new task
  await page.click('[data-on="new-dossier"]');
  await page.waitForSelector('#task-modal', { state: 'visible', timeout: 10000 });
  console.log('DEBUG: task modal opened');
  
  // Fill and save
  await page.selectOption('#dossier-client', { index: 1 });
  await page.fill('#task-title', 'DEBUG-TASK-E2E');
  await page.fill('#task-deadline', '2026-12-31');
  await page.click('[data-on="save-task"]');
  await page.waitForSelector('#task-modal', { state: 'hidden', timeout: 10000 });
  console.log('DEBUG: task saved, modal hidden');
  
  // Find and delete
  const card = page.locator('#kanban-columns .card').filter({ hasText: 'DEBUG-TASK-E2E' }).first();
  await expect(card).toBeVisible();
  const btn = card.locator('[data-on="delete-task"]');
  console.log('DEBUG: delete btn count:', await btn.count());
  
  page.on('console', msg => console.log('BROWSER:', msg.text()));
  
  await btn.click();
  await page.waitForTimeout(1000);
  
  const kcCount = await page.locator('kc-confirm').count();
  console.log('DEBUG: kc-confirm count:', kcCount);
  
  const kcHtml = await page.locator('kc-confirm').innerHTML().catch(() => 'N/A');
  console.log('DEBUG: kc-confirm html:', kcHtml?.slice(0, 200));
  
  const isVisible = await page.locator('kc-confirm').isVisible().catch(() => false);
  console.log('DEBUG: kc-confirm visible:', isVisible);
});