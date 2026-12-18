import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { buildReorderedPdfBytes } from './reorder-pdf';

// 1x1 opaque PNG used to create a resource shared by several pages.
const ONE_PIXEL_PNG = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
));

async function countImageStreams(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes);
  let images = 0;
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream && object.dict.get(PDFName.of('Subtype'))?.toString() === '/Image') {
      images += 1;
    }
  }
  return images;
}

test('reorder reuses shared resources when copying several pages from one source', async () => {
  const source = await PDFDocument.create();
  const sharedImage = await source.embedPng(ONE_PIXEL_PNG);
  for (let i = 0; i < 3; i += 1) {
    const page = source.addPage([100 + i * 100, 100]);
    page.drawImage(sharedImage, { x: 10, y: 10, width: 40, height: 40 });
  }
  const sourceBytes = await source.save();
  const sourceImages = await countImageStreams(sourceBytes);

  const outputBytes = await buildReorderedPdfBytes({
    inputs: ['src'],
    operations: [{ type: 'reorder', sequence: [
      { sourceFileId: 'src', pageIndex: 0 },
      { sourceFileId: 'src', pageIndex: 1 },
      { sourceFileId: 'src', pageIndex: 2 },
    ] }],
    outputName: 'out.pdf',
  }, [{ id: 'src', buffer: sourceBytes }]);

  const output = await PDFDocument.load(outputBytes);
  assert.equal(output.getPageCount(), 3);
  assert.equal(await countImageStreams(outputBytes), sourceImages);
  assert.ok(outputBytes.byteLength < sourceBytes.byteLength * 2, 'shared resources must not be cloned per page');
});

test('reorder preserves order, rotations, multiple sources and duplicate pages', async () => {
  const a = await PDFDocument.create();
  a.addPage([100, 100]);
  a.addPage([200, 200]);
  const b = await PDFDocument.create();
  b.addPage([300, 300]);
  const bytesA = await a.save();
  const bytesB = await b.save();

  const outputBytes = await buildReorderedPdfBytes({
    inputs: ['a', 'b'],
    operations: [{ type: 'reorder', sequence: [
      { sourceFileId: 'b', pageIndex: 0, rotation: 90 },
      { sourceFileId: 'a', pageIndex: 1 },
      { sourceFileId: 'a', pageIndex: 0 },
      { sourceFileId: 'a', pageIndex: 0 },
    ] }],
    outputName: 'out.pdf',
  }, [{ id: 'a', buffer: bytesA }, { id: 'b', buffer: bytesB }]);

  const output = await PDFDocument.load(outputBytes);
  assert.equal(output.getPageCount(), 4);
  assert.deepEqual(output.getPages().map((page) => [page.getWidth(), page.getHeight()]), [
    [300, 300], [200, 200], [100, 100], [100, 100],
  ]);
  assert.equal(output.getPage(0).getRotation().angle, 90);
  assert.equal(output.getPage(1).getRotation().angle, 0);
});
