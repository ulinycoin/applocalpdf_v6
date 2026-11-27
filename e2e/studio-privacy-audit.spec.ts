/**
 * The pre-send privacy check is only worth anything if the cleaning it promises actually happens:
 * this runs the real Studio panel on a generated PDF and asserts the second check comes back empty
 * and the cleaned copy lands on the canvas.
 */
import { test, expect } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function fixtureWithPersonalData(): Promise<string> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([595, 842]);
  page.drawText('Invoice 2024-1127', { x: 60, y: 760, size: 14, font });
  page.drawText('Contact: anna.k@example.com / +1 415 555 0134', { x: 60, y: 730, size: 11, font });
  page.drawText('Account: LV97 HABA 0013 5512 3456 7', { x: 60, y: 700, size: 11, font });
  pdf.setAuthor('Anna Karenina');
  pdf.setTitle('Invoice');
  const dir = mkdtempSync(join(tmpdir(), 'localpdf-privacy-'));
  const file = join(dir, 'invoice.pdf');
  writeFileSync(file, await pdf.save());
  return file;
}

test('privacy check finds personal data, cleans it, and re-checks the result', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __PLAYWRIGHT_TEST__?: boolean }).__PLAYWRIGHT_TEST__ = true;
  });

  const fixture = await fixtureWithPersonalData();
  await page.goto('/app/studio');
  await page.locator('input[type="file"]').first().setInputFiles(fixture);

  const rail = page.getByRole('button', { name: 'Privacy Check' });
  await expect(rail).toBeVisible({ timeout: 90_000 });
  await rail.click();

  await expect(page.getByText('worth a look', { exact: false })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('Email addresses')).toBeVisible();
  await expect(page.getByText('anna.k@example.com', { exact: false })).toBeVisible();
  await expect(page.getByText('Anna Karenina')).toBeVisible();

  await page.getByRole('button', { name: 'Clean this file' }).click();

  await expect(page.getByText('Cleaned and checked again')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('The second', { exact: false })).toBeVisible();
  // The certificate is generated only when every check passed; on free it is offered behind Pro.
  await expect(page.getByRole('button', { name: 'Download certificate (Pro)' })).toBeVisible();

  await page.getByRole('button', { name: 'Studio', exact: true }).click();
  await expect(page.getByText('invoice (cleaned)', { exact: false })).toBeVisible({ timeout: 90_000 });
});
