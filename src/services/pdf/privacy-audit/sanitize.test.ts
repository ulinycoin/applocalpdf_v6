import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { auditPrivacy } from './audit';
import { sanitizePrivacyBytes } from './sanitize';

test('sanitize removes the finding from the text and strips the hidden structure', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Mail a.b@example.com or call +371 2912 3456', { x: 60, y: 760, size: 12, font });
  doc.setAuthor('Jane Roe');
  const field = doc.getForm().createTextField('customer.name');
  field.setText('Jane Roe');
  field.addToPage(page, { x: 60, y: 700, width: 200, height: 20 });
  const bytes = await doc.save();

  const before = await auditPrivacy(new Blob([bytes.slice().buffer as ArrayBuffer]), 'before.pdf');
  assert.deepEqual(before.findings.map((finding) => finding.kind), ['email', 'phone']);

  const result = await sanitizePrivacyBytes(bytes, before.findings.flatMap((finding) => finding.rects));
  const after = await auditPrivacy(new Blob([result.bytes.slice().buffer as ArrayBuffer]), 'after.pdf');

  assert.deepEqual(after.findings, []);
  assert.equal(after.structure.metadata.Author, undefined);
  assert.equal(after.structure.formFields, 0);
  assert.equal(after.structure.annotations, 0);
});
