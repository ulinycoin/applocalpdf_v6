import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, PDFHexString, PDFName, StandardFonts, rgb } from 'pdf-lib';
import { auditPrivacy } from './audit';
import { withoutOverlaps } from './detectors';
import { sanitizePrivacyBytes } from './sanitize';

async function buildPdf(lines: string[], author?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(lines[0] ?? '', { x: 60, y: 760, size: 12, font });
  lines.slice(1).forEach((line, index) => {
    page.drawText(line, { x: 60, y: 740 - index * 18, size: 12, font });
  });
  if (author) {
    doc.setAuthor(author);
  }
  return doc.save();
}

test('audit finds contact and payment details in the text layer with page rects', async () => {
  const bytes = await buildPdf([
    'Invoice for Jane Roe',
    'Mail a.b@example.com or call +371 2912 3456',
    'Account LV80BANK0000435195001',
  ]);
  const report = await auditPrivacy(new Blob([bytes.slice().buffer as ArrayBuffer]), 'invoice.pdf');

  assert.equal(report.version, 'privacy-audit/v1');
  assert.equal(report.pageCount, 1);
  assert.deepEqual(
    report.findings.map((finding) => [finding.kind, finding.value, finding.page]),
    [
      ['email', 'a.b@example.com', 1],
      ['phone', '+371 2912 3456', 1],
      ['iban', 'LV80BANK0000435195001', 1],
    ],
  );
  assert.ok(report.findings.every((finding) => finding.rects.length > 0));
});

test('audit reports author metadata and counts it as hidden structure', async () => {
  const bytes = await buildPdf(['Nothing sensitive here'], 'Jane Roe');
  const report = await auditPrivacy(new Blob([bytes.slice().buffer as ArrayBuffer]), 'clean.pdf');

  assert.deepEqual(report.findings, []);
  assert.equal(report.structure.metadata.Author, 'Jane Roe');
});

test('withoutOverlaps keeps the earlier result order for the UI', () => {
  const matches = withoutOverlaps([
    { kind: 'phone', value: '+371 2912 3456', start: 32, end: 46 },
    { kind: 'email', value: 'a.b@example.com', start: 6, end: 21 },
  ]);

  assert.deepEqual(matches.map((match) => match.kind), ['email', 'phone']);
});

test('audit reports text that a later fill covers, and cleaning removes it', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Confidential salary table', { x: 60, y: 700, size: 14, font });
  page.drawRectangle({ x: 55, y: 680, width: 220, height: 34, color: rgb(0, 0, 0) });
  const bytes = await doc.save();

  const report = await auditPrivacy(new Blob([bytes.slice().buffer as ArrayBuffer]), 'redacted.pdf');
  assert.equal(report.revisions, 1);
  assert.equal(report.coveredText.length, 1);
  assert.equal(report.coveredText[0]!.kind, 'fill');
  assert.match(report.coveredText[0]!.text, /Confidential salary table/u);

  const cleaned = await sanitizePrivacyBytes(bytes, [report.coveredText[0]!.rect]);
  const after = await auditPrivacy(new Blob([cleaned.bytes.slice().buffer as ArrayBuffer]), 'redacted.pdf');
  assert.deepEqual(after.coveredText, []);
});

test('single-stream /Contents does not fail the audit (Chrome-style file)', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const stream = doc.context.flateStream(
    'BT /F1 12 Tf 1 0 0 1 60 700 Tm (Latvian summons: ALEKSEJS KOKOULINS) Tj ET\n0 0 0 rg 55 695 200 18 re f',
  );
  page.node.set(PDFName.of('Contents'), doc.context.register(stream));
  const bytes = await doc.save();
  const report = await auditPrivacy(new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }), 'chrome-style.pdf');
  assert.equal(report.pageCount, 1);
  assert.equal(report.coveredText.length, 1);
  assert.match(report.coveredText[0]!.text, /Latvian summons/);
});

test('audit reports bookmark titles as hidden structure', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Public page text', { x: 60, y: 760, size: 12, font });

  const outlinesRef = doc.context.nextRef();
  const itemRef = doc.context.nextRef();
  doc.context.assign(outlinesRef, doc.context.obj({
    Type: PDFName.of('Outlines'),
    First: itemRef,
    Last: itemRef,
    Count: 1,
  }));
  doc.context.assign(itemRef, doc.context.obj({
    Title: PDFHexString.fromText('Confidential client list'),
    Parent: outlinesRef,
  }));
  doc.catalog.set(PDFName.of('Outlines'), outlinesRef);
  const bytes = await doc.save();

  const report = await auditPrivacy(new Blob([bytes.slice().buffer as ArrayBuffer]), 'bookmarks.pdf');
  assert.deepEqual(report.structure.outlines, ['Confidential client list']);
});
