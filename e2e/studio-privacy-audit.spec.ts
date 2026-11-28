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
  const certificate = page.getByRole('button', { name: 'Download certificate (Pro)' });
  await expect(certificate).toBeVisible();
  // This panel sits on the light convert surface; a dark-theme button class once rendered white text
  // on white and looked like an empty pill, so check the label actually reads against its background.
  const contrast = await certificate.evaluate((element) => {
    const parse = (color: string) => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const channel = (value: number) => {
      const unit = value / 255;
      return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (rgb: number[]) => 0.2126 * channel(rgb[0]!) + 0.7152 * channel(rgb[1]!) + 0.0722 * channel(rgb[2]!);
    const style = getComputedStyle(element);
    let background = style.backgroundColor;
    for (let node = element.parentElement; node && (background === 'rgba(0, 0, 0, 0)' || background === 'transparent'); node = node.parentElement) {
      background = getComputedStyle(node).backgroundColor;
    }
    const ink = luminance(parse(style.color));
    const paper = luminance(parse(background));
    const ratio = (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
    return { ratio, color: style.color, background };
  });
  expect(contrast.ratio, JSON.stringify(contrast)).toBeGreaterThan(3);

  await page.getByRole('button', { name: 'Back to canvas' }).click();
  await expect(page.locator('.privacy-check-summary')).toHaveCount(0);
  await expect(page.getByText('invoice (cleaned)', { exact: false })).toBeVisible({ timeout: 90_000 });
});

test('privacy panel stays readable on a phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    (window as unknown as { __PLAYWRIGHT_TEST__?: boolean }).__PLAYWRIGHT_TEST__ = true;
  });

  const fixture = await fixtureWithPersonalData();
  await page.goto('/app/studio');
  await page.locator('input[type="file"]').first().setInputFiles(fixture);

  await page.getByRole('button', { name: /Open tools/ }).click();
  await page.getByRole('button', { name: 'Privacy Check' }).click();

  await expect(page.getByText('worth a look', { exact: false })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('Email addresses')).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  // Label and values collapsed into one run in an earlier build: no element targeted
  // .privacy-check-row, so "Email addresses" and the address rendered as one line.
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('.privacy-check-row')].map((row) => {
      const label = row.querySelector('.privacy-check-row-label')?.getBoundingClientRect();
      const value = row.querySelector('.privacy-check-row-values')?.getBoundingClientRect();
      return label && value ? { text: row.textContent ?? '', labelBottom: label.bottom, valueTop: value.top } : null;
    }).filter((row): row is { text: string; labelBottom: number; valueTop: number } => row !== null),
  );
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.valueTop, row.text).toBeGreaterThanOrEqual(row.labelBottom - 1);
  }
});
