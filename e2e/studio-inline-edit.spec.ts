import { expect, test } from '@playwright/test';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  clickTextLine,
  enableStudioTestApi,
  fillInlineEditor,
  openEditTool,
  readSavedPageText,
  saveEdits,
  selectFirstPage,
  squash,
  uploadPdf,
  waitForSavedFileId,
  waitForTextLayer,
} from './studio-edit-helpers';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function createTextPdf(name: string): Promise<string> {
  const path = join(__dirname, `inline-${name}.pdf`);
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('INLINE EDIT SAMPLE', { x: 80, y: 700, size: 24, font });
  const bytes = await doc.save();
  writeFileSync(path, bytes);
  return path;
}

async function createSmallTextPdf(name: string): Promise<string> {
  const path = join(__dirname, `inline-small-${name}.pdf`);
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 220]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('SMALL PAGE LINE', { x: 20, y: 170, size: 5, font });
  const bytes = await doc.save();
  writeFileSync(path, bytes);
  return path;
}

async function createNoTextPdf(name: string): Promise<string> {
  const path = join(__dirname, `inline-notext-${name}.pdf`);
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const bytes = await doc.save();
  writeFileSync(path, bytes);
  return path;
}

function safeDelete(path: string): void {
  if (existsSync(path)) {
    unlinkSync(path);
  }
}

test.describe('Studio inline text edit', () => {
  test.beforeEach(async ({ page }) => {
    await enableStudioTestApi(page);
  });

  test('supports inline edit and save', async ({ page }) => {
    const pdfPath = await createTextPdf('text');
    try {
      await uploadPdf(page, pdfPath);
      let currentFileId = await selectFirstPage(page);
      await openEditTool(page, 'Text');
      await waitForTextLayer(page);

      await clickTextLine(page, 0);
      const textarea = page.locator('.studio-edit-textarea').first();
      await expect(textarea).toBeVisible({ timeout: 10_000 });

      const fontSize = await textarea.evaluate((el) => window.getComputedStyle(el).fontSize);
      expect(Number.parseFloat(fontSize)).toBeGreaterThan(10);

      await fillInlineEditor(page, 'INLINE UPDATED');
      await saveEdits(page);
      await expect(page.getByTestId('studio-edit-save-btn')).toBeDisabled({ timeout: 15_000 });

      currentFileId = await waitForSavedFileId(page, currentFileId);
      expect(squash(await readSavedPageText(page, currentFileId))).toContain('INLINEUPDATED');

      // The saved page is reloaded inside the same overlay, so a second edit needs no reopening.
      await waitForTextLayer(page);
      await clickTextLine(page, 0);
      await fillInlineEditor(page, 'INLINE UPDATED AGAIN');
      await saveEdits(page);
      await expect(page.getByTestId('studio-edit-save-btn')).toBeDisabled({ timeout: 15_000 });

      currentFileId = await waitForSavedFileId(page, currentFileId);
      expect(squash(await readSavedPageText(page, currentFileId))).toContain('INLINEUPDATEDAGAIN');
    } finally {
      safeDelete(pdfPath);
    }
  });

  test('preview keeps a small page text visible at its rendered scale', async ({ page }) => {
    const pdfPath = await createSmallTextPdf('scale');
    try {
      await uploadPdf(page, pdfPath);
      await selectFirstPage(page);
      await openEditTool(page, 'Text');
      await waitForTextLayer(page);

      const sheet = page.locator('.studio-edit-canvas-content').first();
      await expect(sheet).toBeVisible({ timeout: 20_000 });
      const sheetHeight = await sheet.evaluate((el) => (el as HTMLElement).clientHeight);
      // A 200x220 pt page is scaled up to the 620px preview width, so 5pt becomes ~3x larger in px.
      expect(sheetHeight / 220).toBeGreaterThan(2.5);

      await clickTextLine(page, 0);
      const textarea = page.locator('.studio-edit-textarea').first();
      await expect(textarea).toBeVisible({ timeout: 10_000 });
      const fontSize = await textarea.evaluate((el) => Number.parseFloat(window.getComputedStyle(el).fontSize));
      expect(fontSize).toBeCloseTo((sheetHeight / 220) * 5, 0);
      expect(fontSize).toBeGreaterThan(10);
    } finally {
      safeDelete(pdfPath);
    }
  });

  test('shows no-text-layer warning for PDF without embedded text', async ({ page }) => {
    const pdfPath = await createNoTextPdf('blank');
    try {
      await uploadPdf(page, pdfPath);
      await selectFirstPage(page);
      await openEditTool(page, 'Text');

      await expect(page.getByText(/no text layer/i)).toBeVisible({ timeout: 15_000 });
    } finally {
      safeDelete(pdfPath);
    }
  });
});
