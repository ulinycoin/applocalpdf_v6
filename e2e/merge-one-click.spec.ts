import { test, expect } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';

async function createPdf(path: string, label: string, pages = 2): Promise<void> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i += 1) {
    const page = doc.addPage([612, 792]);
    page.drawText(`${label} page ${i + 1}`, { x: 40, y: 700 });
  }
  await writeFile(path, await doc.save());
}

test('merge landing turns two picked files into one document with one download click', async ({ page }) => {
  const dir = await mkdtemp(join(tmpdir(), 'localpdf-merge-one-click-'));
  const first = join(dir, 'merge-first.pdf');
  const second = join(dir, 'merge-second.pdf');
  try {
    await createPdf(first, 'FIRST', 2);
    await createPdf(second, 'SECOND', 3);

    await page.goto('/app/studio?tool=merge-pdf&upload=1');
    await expect(page.locator('.studio-tool-rail-upload-btn')).toBeVisible({ timeout: 30_000 });

    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 15_000 }),
      page.locator('.studio-tool-rail-upload-btn').click(),
    ]);
    await chooser.setFiles([first, second]);

    // The deep link merges the two picked PDFs without a separate Merge click: one workspace,
    // the first file's name, both page sets.
    await expect.poll(async () => await page.evaluate(() => {
      const store = (window as unknown as { __LOCALPDF_STUDIO_STORE__?: { getState: () => { documents: Array<{ name: string; pages: unknown[] }> } } }).__LOCALPDF_STUDIO_STORE__;
      const docs = store?.getState().documents ?? [];
      return `${docs.length}:${docs[0]?.pages.length ?? 0}:${docs[0]?.name ?? ''}`;
    }), { timeout: 60_000 }).toBe('1:5:merge-first.pdf');

    await expect(page.getByRole('tab', { name: /merge-first\.pdf/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /merge-second\.pdf/ })).toHaveCount(0);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('merge-first.pdf');
    const saved = join(dir, download.suggestedFilename());
    await download.saveAs(saved);
    const merged = await PDFDocument.load(await readFile(saved));
    expect(merged.getPageCount()).toBe(5);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('merge landing with three files does not merge behind the user', async ({ page }) => {
  const dir = await mkdtemp(join(tmpdir(), 'localpdf-merge-three-'));
  const files = [join(dir, 'one.pdf'), join(dir, 'two.pdf'), join(dir, 'three.pdf')];
  try {
    for (const [index, file] of files.entries()) {
      await createPdf(file, `DOC${index + 1}`, 2);
    }
    await page.goto('/app/studio?tool=merge-pdf&upload=1');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 15_000 }),
      page.locator('.studio-tool-rail-upload-btn').click(),
    ]);
    await chooser.setFiles(files);
    await expect.poll(async () => await page.evaluate(() => {
      const store = (window as unknown as { __LOCALPDF_STUDIO_STORE__?: { getState: () => { documents: Array<{ name: string; pages: unknown[] }> } } }).__LOCALPDF_STUDIO_STORE__;
      return store?.getState().documents.map((doc) => `${doc.name}:${doc.pages.length}`).join('|') ?? '';
    }), { timeout: 60_000 }).toBe('one.pdf:2|two.pdf:2|three.pdf:2');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
