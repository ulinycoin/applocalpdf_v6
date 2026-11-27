import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { auditPrivacy } from './audit';
import { withoutOverlaps } from './detectors';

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
