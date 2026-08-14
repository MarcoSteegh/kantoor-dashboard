import { test, expect, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { login, waitForDashboard } from './fixtures';

const PREFIX = 'E2E-MB-';

const MINIMAL_PDF = '%PDF-1.4\n'
  + '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n'
  + '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n'
  + '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\n'
  + 'trailer<//Root 1 0 R/Size 4>>\n'
  + '%%EOF\n';

async function makeDocx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '</Types>');
  zip.folder('_rels')!.file('.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + '</Relationships>');
  zip.folder('word')!.file('document.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + '<w:body><w:p><w:r><w:t>Aan: {klantnaam}</w:t></w:r></w:p></w:body></w:document>');
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function cleanupTemplates(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const meRes = await fetch('/kantoor-dashboard/api/me.php');
    const me = await meRes.json();
    const token: string = me.user?.csrf_token || '';
    const listRes = await fetch('/kantoor-dashboard/api/templates.php');
    const list = await listRes.json();
    const rows: Array<{ id: number; name: string }> = Array.isArray(list.data?.templates) ? list.data.templates : [];
    for (const row of rows) {
      if (row.name.startsWith('E2E-MB-')) {
        await fetch(`/kantoor-dashboard/api/templates.php?id=${row.id}`, {
          method: 'DELETE',
          headers: { 'X-CSRF-Token': token },
        });
      }
    }
  });
}

test.describe('Modellenbank', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await cleanupTemplates(page);
    await page.click('.main-tab[data-mode="templates"]');
    await page.waitForSelector('#view-templates', { state: 'visible', timeout: 10_000 });
  });

  test.afterEach(async ({ page }) => {
    await cleanupTemplates(page);
  });

  test('vast document uploaden + badge + filter + preview', async ({ page }) => {
    const docName = `${PREFIX}Handboek-${Date.now()}`;

    await page.click('[data-on="add-template"]');
    const modal = page.locator('#template-upload-modal');
    await expect(modal).toBeVisible();

    await page.selectOption('#template-type', 'document');
    await expect(page.locator('#template-type-hint')).toContainText('Vast document');

    await page.fill('#template-name', docName);
    await page.selectOption('#template-category', 'overig');
    await page.setInputFiles('#template-file', {
      name: 'handboek.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(MINIMAL_PDF),
    });

    const uploadResponse = page.waitForResponse(resp => resp.url().includes('/api/templates.php') && resp.request().method() === 'POST');
    await page.click('[data-on="save-template"]');
    await uploadResponse;

    await expect(modal).toBeHidden({ timeout: 10_000 });

    const card = page.locator('.template-card').filter({ hasText: docName });
    await expect(card).toBeVisible({ timeout: 5_000 });
    await expect(card.locator('.template-type-badge')).toHaveText('Vast document');
    await expect(card).toContainText('PDF');
    await expect(card).toContainText('bijgewerkt');

    // Filter: als sjabloon niet zichtbaar, als document wel.
    const waitForListType = (type: string) => page.waitForResponse(resp =>
      resp.url().includes('/api/templates.php')
      && resp.url().includes(`type=${type}`)
      && resp.request().method() === 'GET'
      && resp.status() === 200);

    const tplFilter = waitForListType('template');
    await page.selectOption('#templates-type-filter', 'template');
    await tplFilter;
    await expect(card).toHaveCount(0);

    const docFilter = waitForListType('document');
    await page.selectOption('#templates-type-filter', 'document');
    await docFilter;
    await expect(card).toHaveCount(1);

    const allFilter = page.waitForResponse(resp =>
      resp.url().includes('/api/templates.php')
      && !resp.url().includes('type=')
      && resp.request().method() === 'GET'
      && resp.status() === 200);
    await page.selectOption('#templates-type-filter', '');
    await allFilter;

    // PDF-preview opent de iframe-modal.
    const previewResponse = page.waitForResponse(resp => resp.url().includes('/api/templates.php') && resp.url().includes('action=view'));
    await card.locator('[data-on="preview-template"]').click();
    const resp = await previewResponse;
    expect(resp.status()).toBe(200);
    expect(resp.headers()['content-type']).toContain('application/pdf');
    await expect(page.locator('#template-preview-modal')).toBeVisible();
    await page.click('[data-on="close-template-preview"]');
    await expect(page.locator('#template-preview-modal')).toBeHidden();
  });

  test('sjabloon uploaden toont variabelen-hint en type badge', async ({ page }) => {
    const tplName = `${PREFIX}Concept-${Date.now()}`;
    const docxBuffer = await makeDocx();

    await page.click('[data-on="add-template"]');
    const modal = page.locator('#template-upload-modal');
    await expect(modal).toBeVisible();

    await expect(page.locator('#template-type-hint')).toContainText('variabelen');

    await page.fill('#template-name', tplName);
    await page.selectOption('#template-category', 'fiscaal');
    await page.setInputFiles('#template-file', {
      name: 'concept.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: docxBuffer,
    });

    const uploadResponse = page.waitForResponse(resp => resp.url().includes('/api/templates.php') && resp.request().method() === 'POST');
    await page.click('[data-on="save-template"]');
    await uploadResponse;

    await expect(modal).toBeHidden({ timeout: 10_000 });

    const card = page.locator('.template-card').filter({ hasText: tplName });
    await expect(card).toBeVisible({ timeout: 5_000 });
    await expect(card.locator('.template-type-badge')).toHaveText('Sjabloon');
  });

  test('belangrijk-pin zet document bovenaan', async ({ page }) => {
    const pinnedName = `${PREFIX}Pinned-${Date.now()}`;
    const otherName = `${PREFIX}Overig-${Date.now()}`;

    for (const [name, fileName] of [[pinnedName, 'a.pdf'], [otherName, 'b.pdf']] as const) {
      await page.click('[data-on="add-template"]');
      await page.selectOption('#template-type', 'document');
      await page.fill('#template-name', name);
      await page.setInputFiles('#template-file', {
        name: fileName,
        mimeType: 'application/pdf',
        buffer: Buffer.from(MINIMAL_PDF),
      });
      const up = page.waitForResponse(resp => resp.url().includes('/api/templates.php') && resp.request().method() === 'POST');
      await page.click('[data-on="save-template"]');
      await up;
    }

    await page.selectOption('#templates-type-filter', 'document');

    const pinnedCard = page.locator('.template-card').filter({ hasText: pinnedName });
    await expect(pinnedCard).toBeVisible({ timeout: 5_000 });
    await pinnedCard.locator('[data-on="toggle-template-pin"]').click();
    await expect(pinnedCard).toHaveClass(/pinned/);
    await expect(pinnedCard.locator('.template-pin')).toHaveClass(/active/);

    // Pinned staat als eerste in het grid.
    const firstCard = page.locator('.template-card').first();
    await expect(firstCard).toContainText(pinnedName);
  });
});
