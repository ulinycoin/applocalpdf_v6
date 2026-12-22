import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';
import { readOutlineTitles, removeOutlines } from './pdf-outlines';

test('reads nested bookmark titles and removes the whole tree', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);

  const rootRef = doc.context.nextRef();
  const firstRef = doc.context.nextRef();
  const childRef = doc.context.nextRef();
  const secondRef = doc.context.nextRef();

  doc.context.assign(rootRef, doc.context.obj({
    Type: PDFName.of('Outlines'),
    First: firstRef,
    Last: secondRef,
    Count: 3,
  }));
  doc.context.assign(firstRef, doc.context.obj({
    Title: PDFString.of('First section'),
    Parent: rootRef,
    First: childRef,
    Last: childRef,
    Next: secondRef,
  }));
  doc.context.assign(childRef, doc.context.obj({
    Title: PDFHexString.fromText('Nested confidential line'),
    Parent: firstRef,
  }));
  doc.context.assign(secondRef, doc.context.obj({
    Title: PDFString.of('Second section'),
    Parent: rootRef,
    Prev: firstRef,
  }));
  doc.catalog.set(PDFName.of('Outlines'), rootRef);
  const bytes = await doc.save();

  const loaded = await PDFDocument.load(bytes);
  assert.deepEqual(readOutlineTitles(loaded), ['First section', 'Nested confidential line', 'Second section']);

  assert.equal(removeOutlines(loaded), 3);
  assert.equal(loaded.catalog.get(PDFName.of('Outlines')), undefined);
  assert.deepEqual(readOutlineTitles(loaded), []);
});
