import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFArray, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFRef, StandardFonts, decodePDFRawStream, rgb } from 'pdf-lib';
import { auditPrivacy } from './audit';
import { sanitizePrivacyBytes } from './sanitize';
import { findRedactedStringsInRawBytes } from '../redact-verify';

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
  // A default pdf-lib load writes Producer/Creator/CreationDate back; the certificate check treats
  // any Info key as a leak, so the cleaning path must not reintroduce them.
  assert.deepEqual(after.structure.metadata, {});
  assert.equal(after.structure.formFields, 0);
  assert.equal(after.structure.annotations, 0);
});

test('the cover is painted after a flattened form, so a widget background cannot hide it', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const first = doc.addPage([595, 842]);
  first.drawText('Contact: anna.k@example.com', { x: 60, y: 760, size: 12, font });
  const second = doc.addPage([595, 842]);
  second.drawText('Call +371 2912 3456', { x: 60, y: 760, size: 12, font });
  const field = doc.getForm().createTextField('notes');
  field.setText('Invoice 2024-1127');
  field.addToPage(second, { x: 40, y: 750, width: 320, height: 24, font });
  const bytes = await doc.save();

  const before = await auditPrivacy(new Blob([bytes.slice().buffer as ArrayBuffer]), 'form.pdf');
  const result = await sanitizePrivacyBytes(bytes, before.findings.flatMap((finding) => finding.rects));

  const out = await PDFDocument.load(result.bytes);
  const page = out.getPages()[1]!;
  const contents = page.node.Contents();
  const refs = contents instanceof PDFArray
    ? contents.asArray().filter((ref): ref is PDFRef => ref instanceof PDFRef)
    : contents instanceof PDFRef
      ? [contents]
      : [];
  let stream = '';
  for (const ref of refs) {
    const raw = out.context.lookup(ref);
    if (raw instanceof PDFRawStream) {
      stream += new TextDecoder('latin1').decode(decodePDFRawStream(raw).decode());
    }
  }

  const widgetAt = stream.search(/\/FlatWidget-\d+ Do/);
  const coverAt = stream.lastIndexOf('1 1 1 rg');
  assert.ok(widgetAt >= 0, 'the flattened widget should be in the page stream');
  assert.ok(coverAt > widgetAt, 'the cover must be drawn after the widget appearance');
});

test('sanitize removes bookmark titles so removed text is gone from raw bytes too', async () => {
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

  const before = await auditPrivacy(new Blob([bytes.slice().buffer as ArrayBuffer]), 'bookmarks.pdf');
  assert.deepEqual(before.structure.outlines, ['Confidential client list']);

  const result = await sanitizePrivacyBytes(bytes, []);
  const after = await auditPrivacy(new Blob([result.bytes.slice().buffer as ArrayBuffer]), 'bookmarks-cleaned.pdf');
  assert.deepEqual(after.structure.outlines, []);
  assert.equal(result.structure.outlines, 1);
  assert.deepEqual(findRedactedStringsInRawBytes(result.bytes, ['Confidential client list']), []);
});

test('a covered line that survives in a bookmark is reported and removed end to end', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Confidential salary line', { x: 60, y: 700, size: 14, font });
  page.drawRectangle({ x: 55, y: 680, width: 260, height: 40, color: rgb(0, 0, 0) });

  const outlinesRef = doc.context.nextRef();
  const itemRef = doc.context.nextRef();
  doc.context.assign(outlinesRef, doc.context.obj({
    Type: PDFName.of('Outlines'),
    First: itemRef,
    Last: itemRef,
    Count: 1,
  }));
  doc.context.assign(itemRef, doc.context.obj({
    Title: PDFHexString.fromText('Confidential salary line'),
    Parent: outlinesRef,
  }));
  doc.catalog.set(PDFName.of('Outlines'), outlinesRef);
  const bytes = await doc.save();

  const before = await auditPrivacy(new Blob([bytes.slice().buffer as ArrayBuffer]), 'spark-case.pdf');
  assert.equal(before.coveredText.length, 1);
  assert.deepEqual(before.structure.outlines, ['Confidential salary line']);

  const cleaned = await sanitizePrivacyBytes(
    bytes,
    before.coveredText.map((finding) => finding.rect),
  );
  const after = await auditPrivacy(new Blob([cleaned.bytes.slice().buffer as ArrayBuffer]), 'spark-case-clean.pdf');
  assert.deepEqual(after.coveredText, []);
  assert.deepEqual(after.structure.outlines, []);
  assert.deepEqual(findRedactedStringsInRawBytes(cleaned.bytes, ['Confidential salary line']), []);
});
