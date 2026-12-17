import { expect, test } from '@playwright/test';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  enableStudioTestApi,
  openEditTool,
  saveEdits,
  selectFirstPage,
  uploadPdf,
  waitForTextLayer,
} from './studio-edit-helpers';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function createTwoPagePdf(name: string): Promise<string> {
  const path = join(__dirname, `inline-page-nav-${name}.pdf`);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const label of ['PAGE ONE SECRET', 'PAGE TWO SECRET']) {
    const page = doc.addPage([612, 792]);
    page.drawText(label, { x: 80, y: 700, size: 24, font });
  }
  const bytes = await doc.save();
  writeFileSync(path, bytes);
  return path;
}

function safeDelete(path: string): void {
  if (existsSync(path)) {
    unlinkSync(path);
  }
}

async function drawWhiteoutOverFirstLine(page: import('@playwright/test').Page): Promise<void> {
  const box = await page.locator('.studio-edit-text-highlight').first().boundingBox();
  if (!box) throw new Error('Missing text highlight');
  await page.mouse.move(box.x - 6, box.y - 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 12, box.y + box.height + 4, { steps: 10 });
  await page.mouse.up();
}

test.describe('Studio edit page navigation', () => {
  test.beforeEach(async ({ page }) => {
    await enableStudioTestApi(page);
  });

  test('flips pages inside the editor and saves drafts from both pages', async ({ page }) => {
    const pdfPath = await createTwoPagePdf('save');
    try {
      await uploadPdf(page, pdfPath);
      await selectFirstPage(page);
      await openEditTool(page, 'Text');
      await waitForTextLayer(page);

      await expect(page.getByTestId('studio-edit-page-indicator')).toHaveText('Page 1 / 2');
      await expect(page.getByTestId('studio-edit-prev-page')).toBeDisabled();

      const before = await page.evaluate(() => {
        const store = (window as Window & {
          __LOCALPDF_STUDIO_STORE__?: { getState: () => { documents: Array<{ pages: Array<{ fileId: string }> }> } };
        }).__LOCALPDF_STUDIO_STORE__;
        return store!.getState().documents[0]!.pages.slice(0, 2).map((item) => item.fileId);
      });

      await page.locator('.studio-editor-left-toolbar').getByRole('button', { name: 'Whiteout', exact: true }).click();
      await drawWhiteoutOverFirstLine(page);

      await page.getByTestId('studio-edit-next-page').click();
      await expect(page.getByTestId('studio-edit-page-indicator')).toHaveText('Page 2 / 2');
      await expect(page.getByTestId('studio-edit-next-page')).toBeDisabled();
      await waitForTextLayer(page);
      await drawWhiteoutOverFirstLine(page);

      // Going back restores the pending edit drawn on page 1.
      await page.getByTestId('studio-edit-prev-page').click();
      await expect(page.getByTestId('studio-edit-page-indicator')).toHaveText('Page 1 / 2');
      await expect(page.locator('.studio-editor-element')).toHaveCount(1);

      await page.getByTestId('studio-edit-next-page').click();
      await expect(page.getByTestId('studio-edit-page-indicator')).toHaveText('Page 2 / 2');
      await expect(page.locator('.studio-editor-element')).toHaveCount(1);

      await saveEdits(page);
      await page.waitForFunction((previous) => {
        const store = (window as Window & {
          __LOCALPDF_STUDIO_STORE__?: { getState: () => { documents: Array<{ pages: Array<{ fileId: string }> }> } };
        }).__LOCALPDF_STUDIO_STORE__;
        const pages = store?.getState().documents[0]?.pages ?? [];
        return pages[0]?.fileId !== previous[0] && pages[1]?.fileId !== previous[1];
      }, before, { timeout: 60_000 });

      await expect(page.getByTestId('studio-edit-save-btn')).toBeDisabled();
    } finally {
      safeDelete(pdfPath);
    }
  });
});
