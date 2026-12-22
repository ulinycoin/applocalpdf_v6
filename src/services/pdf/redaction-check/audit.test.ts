import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, PDFHexString, PDFName, StandardFonts, rgb } from 'pdf-lib';
import { checkRedaction, pageContent } from './audit';
import { findCoveredTextRuns } from './shadow-text';

const WHITE = rgb(1, 1, 1);

test('hand-written stream: a fill after the text covers it', () => {
  const content = [
    'BT /F1 12 Tf 1 0 0 1 60 700 Tm (Borrower: Jane Roe) Tj ET',
    '1 1 1 rg 55 695 160 18 re f',
  ].join('\n');
  const found = findCoveredTextRuns(content);
  assert.equal(found.length, 1);
  assert.equal(found[0]!.kind, 'fill');
  assert.equal(found[0]!.color, '#ffffff');
  assert.match(found[0]!.text, /Borrower/);
});

test('a background painted before the text does not count', () => {
  const content = [
    '0.9 0.9 0.9 rg 0 0 595 842 re f',
    'BT /F1 12 Tf 1 0 0 1 60 700 Tm (Visible text) Tj ET',
  ].join('\n');
  assert.deepEqual(findCoveredTextRuns(content), []);
});

test('a fill that misses the text centre does not count', () => {
  const content = [
    'BT /F1 12 Tf 1 0 0 1 60 700 Tm (Left column) Tj ET',
    '0 0 0 rg 400 695 100 18 re f',
  ].join('\n');
  assert.deepEqual(findCoveredTextRuns(content), []);
});

test('pdf-lib PDF with a white box over text is reported', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Account 4471-8829 closed', { x: 60, y: 700, size: 12, font });
  page.drawRectangle({ x: 55, y: 694, width: 200, height: 20, color: WHITE });
  const bytes = await doc.save();

  const report = await checkRedaction(new Blob([bytes.slice().buffer as ArrayBuffer]), 'covered.pdf');
  assert.equal(report.counts.fill, 1);
  assert.equal(report.findings[0]!.page, 1);
  assert.match(report.findings[0]!.text, /4471-8829/);
  assert.ok(report.verdict === 'covered-text' || report.verdict === 'both');
});

test('a PDF whose redacted text was deleted reports no covered text', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Kept line', { x: 60, y: 700, size: 12, font });
  page.drawRectangle({ x: 55, y: 640, width: 120, height: 20, color: WHITE });
  const bytes = await doc.save();

  const report = await checkRedaction(new Blob([bytes.slice().buffer as ArrayBuffer]), 'clean.pdf');
  assert.deepEqual(report.counts, { fill: 0, image: 0 });
  assert.deepEqual(report.findings, []);
});

test('an image drawn over the text is reported', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Name: Anna Karenina', { x: 60, y: 700, size: 12, font });
  const valid = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const image = await doc.embedPng(valid);
  page.drawImage(image, { x: 55, y: 694, width: 200, height: 20 });
  const bytes = await doc.save();

  const report = await checkRedaction(new Blob([bytes.slice().buffer as ArrayBuffer]), 'image.pdf');
  assert.equal(report.counts.image, 1);
  assert.match(report.findings[0]!.text, /Anna/);
});

test('page /Contents as a single stream ref does not throw (Chrome-style file)', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const stream = doc.context.flateStream(
    'BT /F1 12 Tf 1 0 0 1 60 700 Tm (Salary band 7) Tj ET\n0 0 0 rg 55 695 160 18 re f',
  );
  const ref = doc.context.register(stream);
  page.node.set(PDFName.of('Contents'), ref);
  const bytes = await doc.save();

  const reloaded = await PDFDocument.load(bytes);
  assert.match(pageContent(reloaded, 0), /Salary band 7/);

  const report = await checkRedaction(new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }), 'chrome-style.pdf');
  assert.equal(report.counts.fill, 1);
  assert.equal(report.findings[0]!.kind, 'fill');
  assert.notEqual(report.verdict, 'clean');
});

test('bookmark titles make a PDF with no covered page text report hidden structure', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Visible text only', { x: 60, y: 700, size: 12, font });

  const outlinesRef = doc.context.nextRef();
  const itemRef = doc.context.nextRef();
  doc.context.assign(outlinesRef, doc.context.obj({
    Type: PDFName.of('Outlines'),
    First: itemRef,
    Last: itemRef,
    Count: 1,
  }));
  doc.context.assign(itemRef, doc.context.obj({
    Title: PDFHexString.fromText('Deleted salary line'),
    Parent: outlinesRef,
  }));
  doc.catalog.set(PDFName.of('Outlines'), outlinesRef);
  const bytes = await doc.save();

  const report = await checkRedaction(new Blob([bytes.slice().buffer as ArrayBuffer]), 'bookmarks.pdf');
  assert.deepEqual(report.findings, []);
  assert.deepEqual(report.structure.outlines, ['Deleted salary line']);
  assert.equal(report.verdict, 'hidden-structure');
});
