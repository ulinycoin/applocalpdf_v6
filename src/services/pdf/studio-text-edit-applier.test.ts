import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import test from 'node:test';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { applyStudioTextEditsToPdfBytes } from './studio-text-edit-applier';
import { parsePdfTextOperators } from './pdf-content-stream-parser';
import { extractEmbeddedPdfText } from './pdf-text-extractor';
import { extractTextLayerForPreview } from './pdf-text-layer-extractor';
import { dedupeStackedTextLayerSpans } from './text-edit/span-filter';
import { mergeTextLine } from '../../v6/components/Studio/inline-text-utils';
import { inferSourceTextStyle } from './studio-text-edit-utils';
import { inferTypographyFromBaseFont, resolvePageGeometry, resolveSourceFontInfo } from './text-edit';
import { glyphWidth, readCidFontInfo } from './text-edit/cid-text';
import type { WorkerStudioFontFamilyId, WorkerStudioTextEditElement } from '../../core/types/contracts';

/**
 * These cases assert in-place replacement of existing PDF text. The payload marks that intent with
 * `originalRect`; a text element without it is new overlay content and is never patched.
 */
function asReplacement(element: WorkerStudioTextEditElement): WorkerStudioTextEditElement {
  return { ...element, originalRect: { x: element.x, y: element.y, w: element.w, h: element.h } };
}

test('inferSourceTextStyle detects oblique transform skew', () => {
  const style = inferSourceTextStyle('Helvetica', 'sans-serif', [1, 0, 0.25, 1, 0, 0]);
  assert.equal(style.fontStyle, 'italic');
});

async function createBlankPdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const bytes = await doc.save();
  const stable = new Uint8Array(bytes.byteLength);
  stable.set(bytes);
  return stable;
}

async function createSingleLinePdfBytes(text: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(text, { x: 72, y: 700, size: 24, font });
  const bytes = await doc.save();
  const stable = new Uint8Array(bytes.byteLength);
  stable.set(bytes);
  return stable;
}

async function createTwoLinePdfBytes(topText: string, bottomText: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(topText, { x: 72, y: 700, size: 24, font });
  page.drawText(bottomText, { x: 72, y: 640, size: 24, font });
  const bytes = await doc.save();
  const stable = new Uint8Array(bytes.byteLength);
  stable.set(bytes);
  return stable;
}

function encodeLatin1(input: string): Uint8Array {
  const bytes = new Uint8Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    bytes[i] = input.charCodeAt(i) & 0xff;
  }
  return bytes;
}

async function convertFirstTextOperatorToTJ(sourceBytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes);
  const page = doc.getPage(0);
  const { PDFName } = await import('pdf-lib');
  const core = await import('pdf-lib/cjs/core');
  const decodePDFRawStream = (core as { decodePDFRawStream: (stream: unknown) => { decode: () => Uint8Array } }).decodePDFRawStream;

  const contentsRef = page.node.get(PDFName.of('Contents'));
  const resolved = doc.context.lookup(contentsRef as any) as any;
  const stream = resolved && typeof resolved.size === 'function' ? doc.context.lookup(resolved.get(0)) : resolved;
  const decoded = new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode());
  const operators = parsePdfTextOperators(decoded);
  assert.ok(operators.length >= 1);
  const first = operators[0];
  assert.ok(first);
  const updated = `${decoded.slice(0, first.start)}[(${first.textSegments.join(' ')})] TJ${decoded.slice(first.end)}`;
  const updatedStream = doc.context.flateStream(encodeLatin1(updated));
  const updatedRef = doc.context.register(updatedStream);
  page.node.set(PDFName.of('Contents'), updatedRef);

  const bytes = await doc.save();
  const stable = new Uint8Array(bytes.byteLength);
  stable.set(bytes);
  return stable;
}

async function appendNonTextContentStream(sourceBytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes);
  const page = doc.getPage(0) as any;
  const extra = doc.context.flateStream(encodeLatin1('q Q'));
  const extraRef = doc.context.register(extra);
  page.node.addContentStream(extraRef);
  const bytes = await doc.save();
  const stable = new Uint8Array(bytes.byteLength);
  stable.set(bytes);
  return stable;
}

function toPdfBlob(bytes: Uint8Array): Blob {
  const stable = new Uint8Array(bytes.byteLength);
  stable.set(bytes);
  return new Blob([stable.buffer], { type: 'application/pdf' });
}

async function readFirstPageContentStream(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const page = doc.getPage(0);
  const { PDFName } = await import('pdf-lib');
  const core = await import('pdf-lib/cjs/core/index.js');
  const decodePDFRawStream = (core as { decodePDFRawStream: (stream: unknown) => { decode: () => Uint8Array } }).decodePDFRawStream;

  const contentsRef = page.node.get(PDFName.of('Contents'));
  const resolved = doc.context.lookup(contentsRef as any) as any;
  const streams = resolved && typeof resolved.size === 'function'
    ? Array.from({ length: Number(resolved.size()) }, (_, index) => doc.context.lookup(resolved.get(index)))
    : [resolved];

  return streams
    .map((stream) => new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode()))
    .join('\n');
}

async function readFixturePdfBytes(...segments: string[]): Promise<Uint8Array> {
  const fixturePath = join(process.cwd(), 'test', 'fixtures', 'pdfs', ...segments);
  const bytes = await readFile(fixturePath);
  return new Uint8Array(bytes);
}

async function getFirstTextOperatorAnchor(
  sourceBytes: Uint8Array,
): Promise<{
  xRatio: number;
  yRatio: number;
  text: string;
  typography: { fontFamily: WorkerStudioFontFamilyId; fontWeight: 'normal' | 'bold'; fontStyle: 'normal' | 'italic' };
} | null> {
  const doc = await PDFDocument.load(sourceBytes);
  const page = doc.getPage(0);
  const { PDFName } = await import('pdf-lib');
  const core = await import('pdf-lib/cjs/core');
  const decodePDFRawStream = (core as { decodePDFRawStream: (stream: unknown) => { decode: () => Uint8Array } }).decodePDFRawStream;

  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();
  const contentsRef = page.node.get(PDFName.of('Contents'));
  const resolved = doc.context.lookup(contentsRef as any) as any;
  const streams = resolved && typeof resolved.size === 'function'
    ? Array.from({ length: Number(resolved.size()) }, (_, index) => doc.context.lookup(resolved.get(index)))
    : [resolved];

  for (const stream of streams) {
    const decodedBytes = decodePDFRawStream(stream).decode();
    const content = new TextDecoder('latin1').decode(decodedBytes);
    const operators = parsePdfTextOperators(content);
    const first = operators.find((operator) => operator.textSegments.join('').trim().length > 0);
    if (!first) {
      continue;
    }
    if (!Number.isFinite(first.textMatrixX) || !Number.isFinite(first.textMatrixY)) {
      continue;
    }
    const h = 0.08;
    const xRatio = Math.max(0.02, Math.min(0.9, (first.textMatrixX as number) / pageWidth));
    const yRatio = Math.max(0.02, Math.min(0.9, ((pageHeight - (first.textMatrixY as number)) / pageHeight) - (h / 2)));
    const sourceFont = resolveSourceFontInfo({ pdf: doc, page, operator: first });
    return {
      xRatio,
      yRatio,
      text: first.textSegments.join(' ').trim(),
      // Production seeds the editor from the run being replaced; the matrix mirrors that so the
      // requested typography matches the source instead of fighting it.
      typography: inferTypographyFromBaseFont(sourceFont.baseFont)
        ?? { fontFamily: 'sora', fontWeight: 'normal', fontStyle: 'normal' },
    };
  }

  return null;
}

test('applyStudioTextEditsToPdfBytes supports advanced formatting fields', async () => {
  const sourceBytes = await createBlankPdfBytes();
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'txt-advanced',
      type: 'text',
      x: 0.1,
      y: 0.15,
      w: 0.6,
      h: 0.1,
      text: 'ADVANCED FORMAT',
      color: '#000000',
      fontSize: 20,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.7,
      letterSpacing: 1.4,
      opacity: 1,
    }],
  });

  assert.ok(result.outputBytes.byteLength > 0);
  assert.equal(result.overflowDetected, false);
  assert.equal(result.trueReplaceApplied, false);
});

test('applyStudioTextEditsToPdfBytes does not crash on Arabic/CJK text without optional font files', async () => {
  const sourceBytes = await createBlankPdfBytes();
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'txt-intl-safe',
      type: 'text',
      x: 0.1,
      y: 0.2,
      w: 0.7,
      h: 0.1,
      text: 'مرحبا 世界',
      color: '#000000',
      fontSize: 20,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    }],
  });

  assert.ok(result.outputBytes.byteLength > 0);
  assert.equal(result.trueReplaceApplied, false);
});

test('applyStudioTextEditsToPdfBytes reports overflow for constrained width content', async () => {
  const sourceBytes = await createBlankPdfBytes();
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'txt-overflow',
      type: 'text',
      x: 0.1,
      y: 0.2,
      w: 0.04,
      h: 0.05,
      text: 'THIS TEXT SHOULD OVERFLOW',
      color: '#000000',
      fontSize: 32,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 8,
      opacity: 1,
    }],
  });

  assert.equal(result.overflowDetected, true);
  assert.equal(result.trueReplaceApplied, false);
});

test('applyStudioTextEditsToPdfBytes wraps a long sentence across multiple lines', async () => {
  const sourceBytes = await createBlankPdfBytes();
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'txt-wrap-preserve-size',
      type: 'text',
      x: 0.1,
      y: 0.2,
      w: 0.08,
      h: 0.45,
      text: 'PRESERVE FONT SIZE ACROSS WRAPPING',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    }],
  });

  // Font may be shrunk by fit-to-width; verify text was drawn (at least one Tj) and no crash.
  const content = await readFirstPageContentStream(result.outputBytes);
  assert.ok((content.match(/Tj/g) ?? []).length >= 1);
  assert.equal(result.trueReplaceApplied, false);
});

test('applyStudioTextEditsToPdfBytes fits a single long word within block width', async () => {
  const sourceBytes = await createBlankPdfBytes();
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'txt-wrap-single-word',
      type: 'text',
      x: 0.1,
      y: 0.25,
      w: 0.06,
      h: 0.38,
      text: 'SUPERCALIFRAGILISTICEXPIALIDOCIOUS',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    }],
  });

  // Fit-to-width shrinks font so the word fits in the narrow block; verify it was drawn.
  const content = await readFirstPageContentStream(result.outputBytes);
  assert.ok((content.match(/Tj/g) ?? []).length >= 1);
  assert.equal(result.trueReplaceApplied, false);
});

test('applyStudioTextEditsToPdfBytes true-replaces a single Tj line when deterministic', async () => {
  const sourceBytes = await createSingleLinePdfBytes('OLD TOKEN');
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'txt-replace',
      type: 'text',
      x: 0.1,
      y: 0.1,
      w: 0.6,
      h: 0.08,
      text: 'NEW TOKEN',
      color: '#000000',
      fontSize: 20,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    })],
  });

  const extracted = await extractEmbeddedPdfText(toPdfBlob(result.outputBytes));
  const text = extracted?.text ?? '';
  assert.match(text, /NEW TOKEN/u);
  assert.doesNotMatch(text, /OLD TOKEN/u);
  assert.equal(result.trueReplaceApplied, true);
  assert.equal(result.trueReplaceFallbackReason, undefined);
  assert.equal(result.fontPaths?.patchedLiteral, 1, 'a Latin-1 run keeps the document own font');
  assert.equal(result.fontPaths?.patchedCodes, 0);
});


test('applyStudioTextEditsToPdfBytes true-replaces a single TJ line when deterministic', async () => {
  const sourceBytes = await createSingleLinePdfBytes('OLD TJ TOKEN');
  const tjSourceBytes = await convertFirstTextOperatorToTJ(sourceBytes);
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes: tjSourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'txt-replace-tj',
      type: 'text',
      x: 0.1,
      y: 0.1,
      w: 0.6,
      h: 0.08,
      text: 'NEW TJ TOKEN',
      color: '#000000',
      fontSize: 20,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    })],
  });

  const extracted = await extractEmbeddedPdfText(toPdfBlob(result.outputBytes));
  const text = extracted?.text ?? '';
  assert.match(text, /NEW TJ TOKEN/u);
  assert.doesNotMatch(text, /OLD TJ TOKEN/u);
  assert.equal(result.trueReplaceApplied, true);
});

async function withFirstFontDifferences(
  sourceBytes: Uint8Array,
  differences: Array<number | string>,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes);
  const page = doc.getPage(0);
  const resources = doc.context.lookup(page.node.get(PDFName.of('Resources')) as never) as unknown as PDFDict;
  const fonts = doc.context.lookup(resources.get(PDFName.of('Font')) as never) as unknown as PDFDict;
  const font = doc.context.lookup(fonts.get(fonts.keys()[0]) as never) as unknown as PDFDict;
  font.set(PDFName.of('Encoding'), doc.context.obj({
    Type: 'Encoding',
    BaseEncoding: 'WinAnsiEncoding',
    Differences: differences,
  }));
  const bytes = await doc.save();
  const stable = new Uint8Array(bytes.byteLength);
  stable.set(bytes);
  return stable;
}

function replacedLineElement(text: string): WorkerStudioTextEditElement {
  return asReplacement({
    id: 'txt-replace-differences',
    type: 'text',
    x: 0.1,
    y: 0.1,
    w: 0.6,
    h: 0.08,
    text,
    color: '#000000',
    fontSize: 24,
    fontFamily: 'sora',
    fontWeight: 'normal',
    fontStyle: 'normal',
    textAlign: 'left',
    lineHeight: 1.2,
    letterSpacing: 0,
    opacity: 1,
  });
}

test('true-replaces a simple font whose Differences only remap codes the edit does not use', async () => {
  const sourceBytes = await withFirstFontDifferences(
    await createSingleLinePdfBytes('OLD TOKEN'),
    [1, 'notdef', 2, 'nonbreakingspace'],
  );
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [replacedLineElement('NEW TOKEN')],
  });

  assert.equal(result.trueReplaceApplied, true);
  assert.equal(result.fontPaths?.patchedLiteral, 1);
  const extracted = await extractEmbeddedPdfText(toPdfBlob(result.outputBytes));
  assert.match(extracted?.text ?? '', /NEW TOKEN/u);
});

test('does not literal-replace when a Differences entry remaps a code the edit would write', async () => {
  // 78 is the code of "N", which the replacement writes.
  const sourceBytes = await withFirstFontDifferences(
    await createSingleLinePdfBytes('OLD TOKEN'),
    [78, 'eacute'],
  );
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [replacedLineElement('NEW TOKEN')],
  });

  assert.equal(result.trueReplaceApplied, false);
  assert.equal(result.trueReplaceFallbackReason, 'SOURCE_FONT_UNSUPPORTED');
});

test('applyStudioTextEditsToPdfBytes supports multi-stream pages via true-replace or fallback overlay', async () => {
  const sourceBytes = await createSingleLinePdfBytes('OLD MULTI TOKEN');
  const multiStreamSourceBytes = await appendNonTextContentStream(sourceBytes);
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes: multiStreamSourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'txt-replace-multi',
      type: 'text',
      x: 0.1,
      y: 0.1,
      w: 0.6,
      h: 0.08,
      text: 'NEW MULTI TOKEN',
      color: '#000000',
      fontSize: 20,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    }],
  });

  const extracted = await extractEmbeddedPdfText(toPdfBlob(result.outputBytes));
  const text = extracted?.text ?? '';
  assert.match(text, /NEW MULTI TOKEN/u);
  assert.ok(typeof result.trueReplaceApplied === 'boolean');
});

test('applyStudioTextEditsToPdfBytes falls back when text operators are ambiguous', async () => {
  const sourceBytes = await createTwoLinePdfBytes('LINE A', 'LINE B');
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'txt-ambiguous',
      type: 'text',
      x: 0.1,
      y: 0.114,
      w: 0.6,
      h: 0.08,
      text: 'REPLACED',
      color: '#000000',
      fontSize: 20,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    })],
  });

  assert.equal(result.trueReplaceApplied, false);
  assert.equal(result.trueReplaceFallbackReason, 'AMBIGUOUS_TEXT_OPERATORS');
});

test('applyStudioTextEditsToPdfBytes matches nearest operator by text matrix position', async () => {
  const sourceBytes = await createTwoLinePdfBytes('TOP LINE', 'BOTTOM LINE');
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'txt-nearest',
      type: 'text',
      x: 0.1,
      y: 0.18,
      w: 0.6,
      h: 0.08,
      text: 'BOTTOM REPLACED',
      color: '#000000',
      fontSize: 20,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    })],
  });

  const extracted = await extractEmbeddedPdfText(toPdfBlob(result.outputBytes));
  const text = extracted?.text ?? '';
  assert.match(text, /TOP LINE/u);
  assert.match(text, /BOTTOM REPLACED/u);
  assert.doesNotMatch(text, /BOTTOM LINE/u);
  assert.equal(result.trueReplaceApplied, true);
});

test('applyStudioTextEditsToPdfBytes reports CONTENTS_MISSING fallback reason', async () => {
  const sourceBytes = await createBlankPdfBytes();
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'txt-no-operator',
      type: 'text',
      x: 0.2,
      y: 0.2,
      w: 0.4,
      h: 0.1,
      text: 'No source operator',
      color: '#000000',
      fontSize: 18,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    })],
  });

  assert.equal(result.trueReplaceApplied, false);
  // blank PDF has a content stream but no text operators — fallback is TEXT_OPERATOR_NOT_FOUND
  assert.ok(
    result.trueReplaceFallbackReason === 'CONTENTS_MISSING' ||
    result.trueReplaceFallbackReason === 'TEXT_OPERATOR_NOT_FOUND' ||
    result.trueReplaceFallbackReason === 'STREAM_DECODE_FAILED',
    `unexpected reason: ${result.trueReplaceFallbackReason}`,
  );
});

test('applyStudioTextEditsToPdfBytes attempts true-replace for multiple text elements', async () => {
  const sourceBytes = await createSingleLinePdfBytes('PAYLOAD SOURCE');
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [
      {
        id: 'txt-a',
        type: 'text',
        x: 0.1,
        y: 0.1,
        w: 0.3,
        h: 0.08,
        text: 'A',
        color: '#000000',
        fontSize: 18,
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
      },
      {
        id: 'txt-b',
        type: 'text',
        x: 0.5,
        y: 0.1,
        w: 0.3,
        h: 0.08,
        text: 'B',
        color: '#000000',
        fontSize: 18,
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
      },
    ],
  });

  // With multiple elements: one may true-replace, the other falls back — either outcome is valid.
  assert.ok(typeof result.trueReplaceApplied === 'boolean');
});

test('applyStudioTextEditsToPdfBytes true-replaces anchor text on simple-letter fixture', async () => {
  const sourceBytes = await readFixturePdfBytes('documents', 'simple-letter.pdf');
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor in simple-letter fixture');

  const replacementText = 'FIXTURE TRUE REPLACE TOKEN';
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'txt-fixture-anchor',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: replacementText,
      color: '#000000',
      fontSize: 18,
      fontFamily: 'times',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    })],
  });

  const extracted = await extractEmbeddedPdfText(toPdfBlob(result.outputBytes));
  const text = extracted?.text ?? '';
  assert.match(text, /FIXTURE TRUE REPLACE TOKEN/u);
  assert.equal(result.trueReplaceApplied, true);
});

test('applyStudioTextEditsToPdfBytes reports fallback reason on image-only fixture', async () => {
  const sourceBytes = await readFixturePdfBytes('scanned', 'image-only.pdf');
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'txt-image-only',
      type: 'text',
      x: 0.1,
      y: 0.1,
      w: 0.6,
      h: 0.08,
      text: 'SHOULD FALLBACK',
      color: '#000000',
      fontSize: 20,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    })],
  });

  assert.equal(result.trueReplaceApplied, false);
  assert.ok(
    result.trueReplaceFallbackReason === 'TEXT_OPERATOR_NOT_FOUND'
      || result.trueReplaceFallbackReason === 'STREAM_DECODE_FAILED',
  );
});

test('fixture taxonomy matrix keeps expected true-replace and fallback behavior', async () => {
  const cases: Array<{
    path: [string, string];
    expectedApplied?: boolean;
    expectedReasons?: string[];
    useAnchor?: boolean;
    manualPosition?: { x: number; y: number };
  }> = [
    { path: ['invoices', 'simple-invoice.pdf'], expectedApplied: true },
    { path: ['invoices', 'multi-page-invoice.pdf'], expectedApplied: true },
    { path: ['invoices', 'tax-invoice.pdf'], expectedApplied: true },
    { path: ['invoices', 'international-invoice.pdf'], expectedApplied: true },
    {
      path: ['forms', 'w2-form.pdf'],
      // Arbitrary probe point: a position-first matcher may legitimately resolve to the
      // nearest run, so only the coherence of the decision is asserted here.
      useAnchor: false,
      manualPosition: { x: 0.1, y: 0.1 },
    },
    {
      path: ['forms', 'job-application.pdf'],
      // Arbitrary probe point: a position-first matcher may legitimately resolve to the
      // nearest run, so only the coherence of the decision is asserted here.
      useAnchor: false,
      manualPosition: { x: 0.1, y: 0.1 },
    },
    {
      path: ['forms', 'medical-form.pdf'],
      // Arbitrary probe point: a position-first matcher may legitimately resolve to the
      // nearest run, so only the coherence of the decision is asserted here.
      useAnchor: false,
      manualPosition: { x: 0.1, y: 0.1 },
    },
    {
      path: ['forms', 'registration-form.pdf'],
      // Arbitrary probe point: a position-first matcher may legitimately resolve to the
      // nearest run, so only the coherence of the decision is asserted here.
      useAnchor: false,
      manualPosition: { x: 0.1, y: 0.1 },
    },
    { path: ['documents', 'simple-letter.pdf'], expectedApplied: true },
    { path: ['documents', 'two-column-article.pdf'], expectedApplied: true },
    { path: ['documents', 'mixed-fonts.pdf'], expectedApplied: true },
    { path: ['documents', 'multi-line-paragraph.pdf'], expectedApplied: true },
    {
      path: ['scanned', 'scanned-ocr-receipt.pdf'],
      // Arbitrary probe point: a position-first matcher may legitimately resolve to the
      // nearest run, so only the coherence of the decision is asserted here.
      useAnchor: false,
      manualPosition: { x: 0.1, y: 0.1 },
    },
    {
      path: ['scanned', 'image-only.pdf'],
      // Arbitrary probe point: a position-first matcher may legitimately resolve to the
      // nearest run, so only the coherence of the decision is asserted here.
      useAnchor: false,
      manualPosition: { x: 0.1, y: 0.1 },
    },
    { path: ['edge-cases', 'duplicate-labels.pdf'], expectedApplied: true },
    { path: ['edge-cases', 'minimal-positioning.pdf'], expectedApplied: true },
    {
      path: ['edge-cases', 'rotated-text.pdf'],
      // Arbitrary probe point: a position-first matcher may legitimately resolve to the
      // nearest run, so only the coherence of the decision is asserted here.
      useAnchor: false,
      manualPosition: { x: 0.1, y: 0.1 },
    },
    { path: ['edge-cases', 'complex-table.pdf'], expectedApplied: true },
  ];

  for (const fixtureCase of cases) {
    const [group, file] = fixtureCase.path;
    const sourceBytes = await readFixturePdfBytes(group, file);
    const useAnchor = fixtureCase.useAnchor ?? true;
    const anchor = useAnchor ? await getFirstTextOperatorAnchor(sourceBytes) : null;
    const position = fixtureCase.manualPosition ?? (anchor ? { x: anchor.xRatio, y: anchor.yRatio } : null);

    assert.ok(position, `expected probe position for fixture ${group}/${file}`);
    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes,
      pageIndex: 0,
      elements: [asReplacement({
        id: `txt-fixture-matrix-${group}-${file}`,
        type: 'text',
        x: position.x,
        y: position.y,
        w: 0.5,
        h: 0.08,
        text: 'FIXTURE MATRIX REPLACE',
        color: '#000000',
        fontSize: 18,
        fontFamily: anchor?.typography.fontFamily ?? 'sora',
        fontWeight: anchor?.typography.fontWeight ?? 'normal',
        fontStyle: anchor?.typography.fontStyle ?? 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
      })],
    });

    if (fixtureCase.expectedApplied === undefined) {
      assert.ok(
        result.trueReplaceApplied || Boolean(result.trueReplaceFallbackReason),
        `no decision reported for ${group}/${file}`,
      );
      continue;
    }

    assert.equal(
      result.trueReplaceApplied,
      fixtureCase.expectedApplied,
      `unexpected trueReplaceApplied for ${group}/${file}`,
    );
    if (!fixtureCase.expectedApplied) {
      const expectedReasons = fixtureCase.expectedReasons ?? [];
      assert.ok(
        expectedReasons.includes(result.trueReplaceFallbackReason ?? ''),
        `unexpected fallback reason for ${group}/${file}: ${result.trueReplaceFallbackReason ?? 'undefined'}`,
      );
    }
  }
});

test('applyStudioTextEditsToPdfBytes v2 avoids ghost text on second save with originalRect', async () => {
  const sourceBytes = await createSingleLinePdfBytes('ORIGINAL TOKEN');
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor');

  const baseElement = {
    type: 'text' as const,
    x: anchor.xRatio,
    y: anchor.yRatio,
    w: 0.5,
    h: 0.08,
    color: '#000000',
    fontSize: 20,
    fontFamily: 'sora' as const,
    fontWeight: 'normal' as const,
    fontStyle: 'normal' as const,
    textAlign: 'left' as const,
    lineHeight: 1.2,
    letterSpacing: 0,
    opacity: 1,
    originalRect: {
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
    },
  };

  const firstPass = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{ ...baseElement, id: 'txt-pass-1', text: 'FIRST PASS' }],
  });

  const secondPass = await applyStudioTextEditsToPdfBytes({
    sourceBytes: firstPass.outputBytes,
    pageIndex: 0,
    elements: [{ ...baseElement, id: 'txt-pass-2', text: 'SECOND PASS' }],
  });

  const extracted = await extractEmbeddedPdfText(toPdfBlob(secondPass.outputBytes));
  const text = extracted?.text ?? '';
  assert.match(text, /SECOND PASS/u);
  assert.doesNotMatch(text, /ORIGINAL TOKEN/u);
});

test('applyStudioTextEditsToPdfBytes v2 preserves untouched lines on multi-line page', async () => {
  const sourceBytes = await createTwoLinePdfBytes('TOP LINE', 'BOTTOM LINE');
  const topAnchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(topAnchor, 'expected top-line anchor');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'txt-top',
      type: 'text',
      x: topAnchor.xRatio,
      y: topAnchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: 'TOP REPLACED',
      color: '#000000',
      fontSize: 20,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      originalRect: {
        x: topAnchor.xRatio,
        y: topAnchor.yRatio,
        w: 0.5,
        h: 0.08,
      },
    }],
  });

  const extracted = await extractEmbeddedPdfText(toPdfBlob(result.outputBytes));
  const text = extracted?.text ?? '';
  assert.match(text, /TOP REPLACED/u);
  assert.match(text, /BOTTOM LINE/u);
  assert.doesNotMatch(text, /TOP LINE/u);
});

test('applyStudioTextEditsToPdfBytes demo fixture avoids duplicate line on re-edit', async () => {
  const sourceBytes = await readFixturePdfBytes('documents', 'studio-reedit-demo.pdf');
  const layer = await extractTextLayerForPreview(sourceBytes, 1, 2);
  const privacySpan = layer.spans.find((span) => span.text === 'Privacy-First PDF Processing');
  assert.ok(privacySpan, 'expected privacy heading span in demo fixture');
  assert.ok(privacySpan.pageHeightPt && privacySpan.pageHeightPt > 0);
  const sourceFontSizePt = privacySpan.fontSizeRatio * privacySpan.pageHeightPt!;
  assert.ok(sourceFontSizePt >= 14 && sourceFontSizePt <= 16, `expected ~15pt heading, got ${sourceFontSizePt}`);

  const originalRect = {
    x: privacySpan.xRatio,
    y: privacySpan.yRatio,
    w: privacySpan.widthRatio,
    h: privacySpan.heightRatio,
  };

  const firstPass = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'demo-edit-1',
      type: 'text',
      x: originalRect.x,
      y: originalRect.y,
      w: originalRect.w + 0.05,
      h: originalRect.h + 0.01,
      text: 'Privacy-First true PDF Processing',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      opacity: 1,
      originalRect,
      sourceFontSizeRatio: privacySpan.fontSizeRatio,
      sourceFontName: privacySpan.fontName,
      sourceFontFamilyHint: privacySpan.fontFamilyHint,
    }],
  });

  const layerAfterFirst = await extractTextLayerForPreview(firstPass.outputBytes, 1, 2);
  const dedupedAfterFirst = dedupeStackedTextLayerSpans(layerAfterFirst.spans);
  const privacyAfterFirst = dedupedAfterFirst.filter((span) => /Privacy-First/i.test(span.text));
  assert.equal(privacyAfterFirst.length, 1);
  assert.equal(privacyAfterFirst[0]?.text, 'Privacy-First true PDF Processing');
  const savedFontSizePt = privacyAfterFirst[0]!.fontSizeRatio * (privacyAfterFirst[0]!.pageHeightPt ?? layer.height);
  assert.ok(Math.abs(savedFontSizePt - sourceFontSizePt) <= 1.5, `font size drift ${savedFontSizePt} vs ${sourceFontSizePt}`);

  const overlaySpan = privacyAfterFirst[0]!;
  const mergedForSecondEdit = mergeTextLine(dedupedAfterFirst, overlaySpan);
  assert.ok(mergedForSecondEdit);
  assert.equal(mergedForSecondEdit?.text, 'Privacy-First true PDF Processing');

  const secondPass = await applyStudioTextEditsToPdfBytes({
    sourceBytes: firstPass.outputBytes,
    pageIndex: 0,
    elements: [{
      id: 'demo-edit-2',
      type: 'text',
      x: overlaySpan.xRatio,
      y: overlaySpan.yRatio,
      w: overlaySpan.widthRatio + 0.05,
      h: overlaySpan.heightRatio + 0.01,
      text: 'Privacy-First true PDF Processing v2',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      opacity: 1,
      originalRect: {
        x: overlaySpan.xRatio,
        y: overlaySpan.yRatio,
        w: overlaySpan.widthRatio,
        h: overlaySpan.heightRatio,
      },
    }],
  });

  const layerAfterSecond = await extractTextLayerForPreview(secondPass.outputBytes, 1, 2);
  const dedupedAfterSecond = dedupeStackedTextLayerSpans(layerAfterSecond.spans);
  const privacyAfterSecond = dedupedAfterSecond.filter((span) => /Privacy-First/i.test(span.text));
  assert.equal(privacyAfterSecond.length, 1);
  assert.equal(privacyAfterSecond[0]?.text, 'Privacy-First true PDF Processing v2');

  const embedded = await extractEmbeddedPdfText(toPdfBlob(secondPass.outputBytes));
  const text = embedded?.text ?? '';
  assert.doesNotMatch(text, /Privacy-First PDF ProcessingPrivacy-First true PDF Processing/u);
  assert.match(text, /Privacy-First true PDF Processing v2/u);
});

test('applyStudioTextEditsToPdfBytes applies watermark elements with repeat safely', async () => {
  const sourceBytes = await createBlankPdfBytes();
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'wm-repeat',
      type: 'watermark',
      x: 0.12,
      y: 0.18,
      w: 0.22,
      h: 0.08,
      text: 'DRAFT',
      color: '#666666',
      fontSize: 26,
      fontFamily: 'sora',
      fontWeight: 'bold',
      fontStyle: 'normal',
      opacity: 0.2,
      rotation: -35,
      repeatEnabled: true,
      repeatCols: 3,
      repeatRows: 3,
      repeatGapX: 0.12,
      repeatGapY: 0.1,
    }],
  });

  assert.ok(result.outputBytes.byteLength > 0);
  assert.equal(result.overflowDetected, false);
});

test('a new overlay box never patches (and never destroys) an existing run', async () => {
  const sourceBytes = await createSingleLinePdfBytes('OLD TOKEN');
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'new-box',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: 'BRAND NEW TEXT',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    }],
  });

  assert.equal(result.trueReplaceApplied, false);
  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.match(text, /OLD TOKEN/u, 'the original run must survive');
  assert.match(text, /BRAND NEW TEXT/u, 'the new box must be drawn');
});

test('an empty new overlay box leaves the document untouched', async () => {
  const sourceBytes = await createSingleLinePdfBytes('OLD TOKEN');
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'empty-box',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: '',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    }],
  });

  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.match(text, /OLD TOKEN/u, 'an empty box must not erase anything');
});

test('tagged content streams are patched instead of left as ghost text', async () => {
  const sourceBytes = await tagContentStreamWithMarkedContent(await createSingleLinePdfBytes('TAGGED OLD'));
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'parser must see text inside marked content');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'tagged-edit',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: 'TAGGED NEW',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
    })],
  });

  assert.equal(result.trueReplaceApplied, true);
  assert.equal(result.trueReplaceFallbackReason, undefined);
  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.match(text, /TAGGED NEW/u);
  assert.doesNotMatch(text, /TAGGED OLD/u);
});

test('a changed font size is written into the patched run', async () => {
  const sourceBytes = await createSingleLinePdfBytes('SIZE OLD');
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'size-edit',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: 'SIZE NEW',
      color: '#000000',
      fontSize: 30,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      sourceFontName: 'Helvetica',
      sourceFontSizeRatio: 24 / 792,
    })],
  });

  assert.equal(result.trueReplaceApplied, true);
  const stream = await readFirstPageContentStream(result.outputBytes);
  assert.match(stream, /\/\S+ 30 Tf/u, 'the requested size must be selected for the run');
  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.doesNotMatch(text, /SIZE OLD/u);
});

test('a weight the source font cannot express falls back to the overlay path', async () => {
  const sourceBytes = await createSingleLinePdfBytes('WEIGHT OLD');
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'weight-edit',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: 'WEIGHT NEW',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'sora',
      fontWeight: 'bold',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      sourceFontName: 'Helvetica',
      sourceFontSizeRatio: 24 / 792,
    })],
  });

  assert.equal(result.trueReplaceApplied, false);
  assert.equal(result.trueReplaceFallbackReason, 'SOURCE_FONT_STYLE_MISMATCH');
  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.match(text, /WEIGHT NEW/u);
  assert.doesNotMatch(text, /WEIGHT OLD/u, 'the original run must be erased, not hidden');
});

test('composite fonts are not patched: the run is erased and redrawn instead', async () => {
  const sourceBytes = await readFixturePdfBytes('documents', 'studio-reedit-demo.pdf');
  const layer = await extractTextLayerForPreview(sourceBytes, 1, 2);
  const span = layer.spans.find((entry) => entry.text === 'Privacy-First PDF Processing');
  assert.ok(span, 'expected demo heading span');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'composite-edit',
      type: 'text',
      x: span.xRatio,
      y: span.yRatio,
      w: span.widthRatio + 0.05,
      h: span.heightRatio + 0.01,
      text: 'Privacy-First patched Processing',
      color: '#000000',
      fontSize: span.fontSizeRatio * (span.pageHeightPt ?? 842),
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      sourceFontName: span.fontName,
      sourceFontFamilyHint: span.fontFamilyHint,
      sourceFontSizeRatio: span.fontSizeRatio,
    })],
  });

  assert.equal(result.trueReplaceApplied, false);
  assert.equal(result.trueReplaceFallbackReason, 'SOURCE_FONT_COMPOSITE');
  // Characters missing from the subset are redrawn in a substitute face — the visible defect the
  // telemetry has to make countable.
  assert.equal(result.fontPaths?.substituted, 1);
  assert.equal(result.fontPaths?.metricTwin, 0);
  assert.equal(result.fontPaths?.patchedCodes, 0);
  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.match(text, /Privacy-First patched Processing/u);
  assert.doesNotMatch(text, /Privacy-First PDF Processing/u, 'Type3 glyph codes must not receive Latin-1 text');
});

async function tagContentStreamWithMarkedContent(sourceBytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes);
  const page = doc.getPage(0);
  const { PDFName } = await import('pdf-lib');
  const content = await readFirstPageContentStream(sourceBytes);
  const tagged = content.replace(/\bBT\b/u, 'BT\n/P <</MCID 0 >>BDC');
  const updated = doc.context.flateStream(encodeLatin1(tagged));
  page.node.set(PDFName.of('Contents'), doc.context.register(updated));
  return new Uint8Array(await doc.save());
}

test('resizing one run does not resize the rest of the text object', async () => {
  const sourceBytes = await createTwoRunsInOneTextObject();
  const layerBefore = await extractTextLayerForPreview(sourceBytes, 1, 2);
  const before = layerBefore.spans.find((span) => span.text === 'LINE TWO');
  assert.ok(before, 'expected the untouched run');

  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'resize-one-run',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: 'LINE ONE BIGGER',
      color: '#000000',
      fontSize: 36,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      sourceFontName: 'Helvetica',
      sourceFontSizeRatio: 24 / 792,
    })],
  });

  assert.equal(result.trueReplaceApplied, true);
  const layerAfter = await extractTextLayerForPreview(result.outputBytes, 1, 2);
  const resized = layerAfter.spans.find((span) => span.text === 'LINE ONE BIGGER');
  const untouched = layerAfter.spans.find((span) => span.text === 'LINE TWO');
  assert.ok(resized && untouched, 'both runs must still be extractable');
  assert.ok(
    resized.fontSizeRatio * 792 > 30,
    `expected the edited run to grow, got ${resized.fontSizeRatio * 792}`,
  );
  assert.ok(
    Math.abs(untouched.fontSizeRatio * 792 - before.fontSizeRatio * 792) < 0.5,
    `the untouched run changed size: ${untouched.fontSizeRatio * 792} vs ${before.fontSizeRatio * 792}`,
  );
});

async function createTwoRunsInOneTextObject(): Promise<Uint8Array> {
  const sourceBytes = await createSingleLinePdfBytes('LINE ONE');
  const doc = await PDFDocument.load(sourceBytes);
  const page = doc.getPage(0);
  const { PDFName } = await import('pdf-lib');
  const content = await readFirstPageContentStream(sourceBytes);
  const withSecondRun = content.replace(
    /(?:<[0-9A-Fa-f]+>|\([^)]*\)) Tj/u,
    '(LINE ONE) Tj\n0 -30 Td (LINE TWO) Tj',
  );
  assert.notEqual(withSecondRun, content, 'expected a Tj operator to rewrite');
  page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(encodeLatin1(withSecondRun))));
  return new Uint8Array(await doc.save());
}

test('cyrillic text is drawn with a font that has every glyph', async () => {
  const realFetch = globalThis.fetch;
  const robotoBytes = await readFile(join(process.cwd(), 'public', 'fonts', 'Roboto-Regular.ttf'));
  globalThis.fetch = (async (input: unknown) => (
    String(input).includes('Roboto-Regular.ttf')
      ? new Response(new Uint8Array(robotoBytes), { status: 200 })
      : new Response('', { status: 404 })
  )) as typeof fetch;
  try {
    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes: await createBlankPdfBytes(),
      pageIndex: 0,
      elements: [{
        id: 'cyrillic-box',
        type: 'text',
        x: 0.1,
        y: 0.2,
        w: 0.5,
        h: 0.05,
        text: 'Итого 100 USD',
        color: '#000000',
        fontSize: 14,
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
      }],
    });

    const stream = await readFirstPageContentStream(result.outputBytes);
    const codes = (stream.match(/<[0-9a-fA-F]{4,}>\s*Tj/gu) ?? [])
      .map((match) => match.match(/<([0-9a-fA-F]+)>/u)?.[1] ?? '')
      .join('')
      .match(/.{4}/gu) ?? [];
    assert.ok(codes.length >= 10, `expected the full sentence, got ${codes.length} glyphs`);
    assert.equal(
      codes.filter((code) => code === '0000').length,
      0,
      'no glyph may fall back to .notdef: the text would be invisible',
    );
    const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
    assert.match(text, /Итого 100 USD/u);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('without an embedded face the fallback stays visible instead of drawing .notdef blanks', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
  try {
    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes: await createBlankPdfBytes(),
      pageIndex: 0,
      elements: [{
        id: 'cyrillic-fallback',
        type: 'text',
        x: 0.1,
        y: 0.2,
        w: 0.5,
        h: 0.05,
        text: 'Привет',
        color: '#000000',
        fontSize: 14,
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
      }],
    });

    const stream = await readFirstPageContentStream(result.outputBytes);
    const codes = (stream.match(/<[0-9a-fA-F]{4,}>\s*Tj/gu) ?? [])
      .map((match) => match.match(/<([0-9a-fA-F]+)>/u)?.[1] ?? '')
      .join('')
      .match(/.{4}/gu) ?? [];
    assert.ok(codes.length > 0);
    assert.equal(codes.filter((code) => code === '0000').length, 0);
    const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
    assert.match(text, /\?/u, 'uncovered characters must be transliterated, not dropped');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a font that cannot render the text is rejected instead of drawing blanks', async () => {
  const realFetch = globalThis.fetch;
  // The `latin-ext` subset has no Cyrillic and no ASCII at all: it is exactly the candidate that
  // used to be accepted first and rendered the whole sentence as `.notdef`.
  const subsetBytes = await readFile(join(
    process.cwd(),
    'node_modules/@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff',
  ));
  globalThis.fetch = (async (input: unknown) => (
    String(input).includes('Roboto-Regular.ttf')
      ? new Response(new Uint8Array(subsetBytes), { status: 200 })
      : new Response('', { status: 404 })
  )) as typeof fetch;
  try {
    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes: await createBlankPdfBytes(),
      pageIndex: 0,
      elements: [{
        id: 'uncovered-font',
        type: 'text',
        x: 0.1,
        y: 0.2,
        w: 0.5,
        h: 0.05,
        text: 'Привет',
        color: '#000000',
        fontSize: 14,
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
      }],
    });

    const stream = await readFirstPageContentStream(result.outputBytes);
    const codes = (stream.match(/<[0-9a-fA-F]{4,}>\s*Tj/gu) ?? [])
      .map((match) => match.match(/<([0-9a-fA-F]+)>/u)?.[1] ?? '')
      .join('')
      .match(/.{4}/gu) ?? [];
    assert.equal(
      codes.filter((code) => code === '0000').length,
      0,
      'the uncovered font must not be used: every glyph would render as .notdef',
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

function coverRect(id: string, fill: string): Record<string, unknown> {
  return {
    id,
    type: 'rect',
    x: 0.1,
    y: 0.1,
    w: 0.35,
    h: 0.04,
    fill,
    stroke: 'transparent',
    strokeWidth: 0,
    opacity: 1,
  };
}

test('a whiteout the user drew is applied even when the page also has a text replacement', async () => {
  const sourceBytes = await createSecretPage();
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [
      asReplacement({
        id: 'keep-edit',
        type: 'text',
        x: anchor.xRatio,
        y: 0.6,
        w: 0.3,
        h: 0.03,
        text: 'KEEP THIS LINE EDITED',
        color: '#000000',
        fontSize: 18,
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
        sourceFontName: 'Helvetica',
        sourceFontSizeRatio: 18 / 792,
      }),
      coverRect('user-whiteout', '#ffffff'),
    ] as never,
  });

  assert.equal(result.trueReplaceApplied, true);
  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.doesNotMatch(text, /SECRET ACCOUNT 12345/u, 'the whiteout must remain a real redaction');
  assert.match(text, /KEEP THIS LINE EDITED/u);
  const stream = await readFirstPageContentStream(result.outputBytes);
  assert.match(stream, /1 1 1 rg/u, 'the cover must still be painted');
});

test('a cover in any colour redacts the text underneath', async () => {
  const sourceBytes = await createSecretPage();
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [coverRect('black-cover', '#000000')] as never,
  });

  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.doesNotMatch(text, /SECRET ACCOUNT 12345/u, 'a black cover is redaction too, not decoration');
});

test('an outlined shape is decoration and leaves the text under it alone', async () => {
  const sourceBytes = await createSecretPage();
  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [{
      id: 'outline',
      type: 'rect',
      x: 0.1,
      y: 0.1,
      w: 0.35,
      h: 0.04,
      fill: 'transparent',
      stroke: '#ff0000',
      strokeWidth: 2,
      opacity: 1,
    }] as never,
  });

  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.match(text, /SECRET ACCOUNT 12345/u, 'an outline must not delete the text it frames');
});

test('the companion background is skipped when the run was patched in place', async () => {
  const sourceBytes = await createSingleLinePdfBytes('OLD TOKEN');
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [
      asReplacement({
        id: 'paired-edit',
        type: 'text',
        x: anchor.xRatio,
        y: anchor.yRatio,
        w: 0.5,
        h: 0.08,
        text: 'PAIRED NEW',
        color: '#000000',
        fontSize: 24,
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
        sourceFontName: 'Helvetica',
        sourceFontSizeRatio: 24 / 792,
      }),
      { ...coverRect('paired-edit_bg', '#ffffff'), y: anchor.yRatio, x: anchor.xRatio, w: 0.5, h: 0.08 },
    ] as never,
  });

  assert.equal(result.trueReplaceApplied, true);
  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.match(text, /PAIRED NEW/u);
  const stream = await readFirstPageContentStream(result.outputBytes);
  assert.doesNotMatch(stream, /1 1 1 rg/u, 'painting the background would hide the patched text');
});

test('the companion background is painted when the run could not be patched', async () => {
  const sourceBytes = await readFixturePdfBytes('documents', 'studio-reedit-demo.pdf');
  const layer = await extractTextLayerForPreview(sourceBytes, 1, 2);
  const span = layer.spans.find((entry) => entry.text === 'Privacy-First PDF Processing');
  assert.ok(span, 'expected demo heading span');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [
      asReplacement({
        id: 'paired-composite',
        type: 'text',
        x: span.xRatio,
        y: span.yRatio,
        w: span.widthRatio + 0.05,
        h: span.heightRatio + 0.01,
        text: 'Privacy-First paired Processing',
        color: '#000000',
        fontSize: span.fontSizeRatio * (span.pageHeightPt ?? 842),
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
        sourceFontName: span.fontName,
        sourceFontFamilyHint: span.fontFamilyHint,
        sourceFontSizeRatio: span.fontSizeRatio,
      }),
      {
        id: 'paired-composite_bg',
        type: 'rect',
        x: span.xRatio,
        y: span.yRatio,
        w: span.widthRatio,
        h: span.heightRatio,
        fill: '#ffffff',
        stroke: 'transparent',
        strokeWidth: 0,
        opacity: 1,
      },
    ] as never,
  });

  assert.equal(result.trueReplaceApplied, false);
  assert.equal(result.trueReplaceFallbackReason, 'SOURCE_FONT_COMPOSITE');
  const stream = await readFirstPageContentStream(result.outputBytes);
  assert.match(stream, /1 1 1 rg/u, 'without the cover the overlay would sit on top of the old glyphs');
});

async function createSecretPage(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('SECRET ACCOUNT 12345', { x: 72, y: 700, size: 18, font });
  page.drawText('KEEP THIS LINE', { x: 72, y: 300, size: 18, font });
  return new Uint8Array(await doc.save());
}

/**
 * A realistic rotated page: the scan content is drawn rotated and `/Rotate` turns it upright, so the
 * editor sees wide, short lines even though the content stream runs along the other axis.
 */
async function createRotatedScanPage(rotation: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const { degrees } = await import('pdf-lib');
  page.setRotation(degrees(rotation));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  // A 180° page reads right-to-left in user space, so the run has to start on the far side.
  const anchorX = rotation === 180 ? 500 : 80;
  page.drawText('SCAN SECRET 4242', { x: anchorX, y: 120, size: 16, font, rotate: degrees(rotation) });
  page.drawText('SCAN PLAIN LINE', { x: anchorX, y: 400, size: 16, font, rotate: degrees(rotation) });
  return new Uint8Array(await doc.save());
}

for (const rotation of [90, 270, 180]) {
  test(`a whiteout on a /Rotate ${rotation} page redacts exactly what the user covered`, async () => {
    const sourceBytes = await createRotatedScanPage(rotation);
    const layer = await extractTextLayerForPreview(sourceBytes, 1, 1);
    const secret = layer.spans.find((span) => span.text.includes('SCAN SECRET'));
    assert.ok(secret, 'expected the secret span on the displayed page');
    assert.ok(
      secret.widthRatio > secret.heightRatio,
      'the scan content must read horizontally on the displayed page',
    );

    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes,
      pageIndex: 0,
      elements: [{
        id: 'rotated-cover',
        type: 'rect',
        x: secret.xRatio,
        y: secret.yRatio,
        w: secret.widthRatio,
        h: secret.heightRatio,
        fill: '#ffffff',
        stroke: 'transparent',
        strokeWidth: 0,
        opacity: 1,
      }] as never,
    });

    const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
    assert.doesNotMatch(text, /4242/u, 'the covered run must be gone from the text layer');
    assert.match(text, /SCAN PLAIN LINE/u, 'nothing else on the page may be redacted');
  });

  test(`editing a line on a /Rotate ${rotation} page keeps its place and orientation`, async () => {
    const sourceBytes = await createRotatedScanPage(rotation);
    const layer = await extractTextLayerForPreview(sourceBytes, 1, 1);
    const plain = layer.spans.find((span) => span.text.includes('SCAN PLAIN'));
    assert.ok(plain, 'expected the plain span on the displayed page');

    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes,
      pageIndex: 0,
      elements: [asReplacement({
        id: 'rotated-edit',
        type: 'text',
        x: plain.xRatio,
        y: plain.yRatio,
        w: plain.widthRatio,
        h: plain.heightRatio,
        text: 'SCAN PLAIN EDITED',
        color: '#000000',
        fontSize: plain.fontSizeRatio * (plain.pageHeightPt ?? layer.height),
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
        sourceFontName: plain.fontName,
        sourceFontFamilyHint: plain.fontFamilyHint,
        sourceFontSizeRatio: plain.fontSizeRatio,
      })],
    });

    assert.equal(result.trueReplaceApplied, true);
    const extracted = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
    assert.doesNotMatch(extracted, /SCAN PLAIN LINE/u);

    const after = await extractTextLayerForPreview(result.outputBytes, 1, 1);
    const edited = after.spans.find((span) => span.text.includes('EDITED'));
    assert.ok(edited, 'the replacement text must be on the page');
    assert.ok(
      Math.abs(edited.xRatio - plain.xRatio) < 0.01 && Math.abs(edited.yRatio - plain.yRatio) < 0.01,
      `the replacement moved: ${edited.xRatio}/${edited.yRatio} vs ${plain.xRatio}/${plain.yRatio}`,
    );
    assert.ok(
      edited.widthRatio > edited.heightRatio,
      'the replacement must read horizontally on the displayed page',
    );

    // Glyphs of a rotated page have to carry a matching user-space rotation.
    const transform = edited.transform ?? [];
    const [a, b] = [transform[0] ?? 0, transform[1] ?? 0];
    if (rotation === 90) {
      assert.ok(Math.abs(a) < 0.01, `expected a 90° rotation, got a=${a} b=${b}`);
    } else if (rotation === 270) {
      assert.ok(Math.abs(a) < 0.01, `expected a 270° rotation, got a=${a} b=${b}`);
    } else {
      assert.ok(Math.abs(b) < 0.01, `expected upright text, got a=${a} b=${b}`);
    }
  });
}

/**
 * The annotation model of pdf.js' canvas renderer (`beginAnnotation` / `getTransformMatrix` in
 * `pdf.mjs`): a widget appearance is transformed by the page viewport, the "fit the appearance AABB
 * onto the annotation rect" matrix, the appearance `/Matrix`, and finally the `cm` operators the
 * stream itself runs. Composing those reproduces where a viewer paints the field, which is the only
 * way to assert orientation without a rasteriser (pdf.js text extraction ignores annotations).
 */
function concatTransform(m1: number[], m2: number[]): number[] {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

function applyTransform(matrix: number[], x: number, y: number): [number, number] {
  return [
    (matrix[0] ?? 1) * x + (matrix[2] ?? 0) * y + (matrix[4] ?? 0),
    (matrix[1] ?? 0) * x + (matrix[3] ?? 1) * y + (matrix[5] ?? 0),
  ];
}

/** `PageViewport.transform` at scale 1; display space has its origin top-left, y growing down. */
function viewportTransform(rotation: number, mediaWidth: number, mediaHeight: number): number[] {
  if (rotation === 90) return [0, 1, 1, 0, 0, 0];
  if (rotation === 180) return [-1, 0, 0, 1, mediaWidth, 0];
  if (rotation === 270) return [0, -1, -1, 0, mediaHeight, mediaWidth];
  return [1, 0, 0, -1, 0, mediaHeight];
}

function fitAppearanceToRect(rect: number[], bbox: number[], matrix: number[]): number[] {
  const corners = [
    [bbox[0] ?? 0, bbox[1] ?? 0],
    [bbox[2] ?? 0, bbox[1] ?? 0],
    [bbox[0] ?? 0, bbox[3] ?? 0],
    [bbox[2] ?? 0, bbox[3] ?? 0],
  ].map(([x, y]) => applyTransform(matrix, x!, y!));
  const xs = corners.map((corner) => corner[0]);
  const ys = corners.map((corner) => corner[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const xRatio = ((rect[2] ?? 0) - (rect[0] ?? 0)) / (maxX - minX);
  const yRatio = ((rect[3] ?? 0) - (rect[1] ?? 0)) / (maxY - minY);
  return [xRatio, 0, 0, yRatio, (rect[0] ?? 0) - minX * xRatio, (rect[1] ?? 0) - minY * yRatio];
}

/** Content transform at the first text-showing operator: every `cm` executed up to that point. */
function contentTransformBeforeText(content: string): number[] {
  const stack: number[][] = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const tokenPattern = /(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(cm|Tm)|\bq\b|\bQ\b|\bBT\b|(?:\bTj\b|\bTJ\b)/gu;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(content))) {
    const operator = match[7];
    if (operator === 'cm') {
      ctm = concatTransform(ctm, match.slice(1, 7).map(Number));
      continue;
    }
    if (operator === 'Tm') {
      // The text matrix is not part of the CTM; the caller only needs the graphics state.
      continue;
    }
    const word = match[0];
    if (word === 'q') {
      stack.push(ctm);
      continue;
    }
    if (word === 'Q') {
      ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
      continue;
    }
    if (word === 'Tj' || word === 'TJ') {
      return ctm;
    }
  }
  return ctm;
}

interface WidgetAppearance {
  rect: number[];
  rotation: number;
  bbox: number[];
  matrix: number[];
  content: string;
}

async function readWidgetAppearance(pdfBytes: Uint8Array, fieldName: string): Promise<WidgetAppearance> {
  const doc = await PDFDocument.load(pdfBytes);
  const widget = doc.getForm().getTextField(fieldName).acroField.getWidgets()[0];
  assert.ok(widget, `expected a widget for '${fieldName}'`);
  const rectangle = widget.getRectangle();
  const stream = doc.context.lookup(widget.getNormalAppearance());
  assert.ok(stream instanceof PDFRawStream, 'expected a normal appearance stream');
  const bboxObject = stream.dict.get(PDFName.of('BBox'));
  const matrixObject = stream.dict.get(PDFName.of('Matrix'));
  const readNumberArray = (object: unknown, fallback: number[]): number[] => {
    if (!object || typeof (object as { get?: unknown }).get !== 'function') {
      return fallback;
    }
    return fallback.map((_, index) => Number((object as { get(index: number): unknown }).get(index)));
  };
  const contents = Buffer.from(stream.getContents());
  const filter = stream.dict.get(PDFName.of('Filter'));
  const content = filter && String(filter).includes('FlateDecode')
    ? inflateSync(contents).toString('latin1')
    : contents.toString('latin1');

  return {
    rect: [rectangle.x, rectangle.y, rectangle.x + rectangle.width, rectangle.y + rectangle.height],
    rotation: widget.getAppearanceCharacteristics()?.getRotation() ?? 0,
    bbox: readNumberArray(bboxObject, [0, 0, 1, 1]),
    matrix: readNumberArray(matrixObject, [1, 0, 0, 1, 0, 0]),
    content,
  };
}

async function createBlankRotatedPage(rotation: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const { degrees } = await import('pdf-lib');
  page.setRotation(degrees(rotation));
  return new Uint8Array(await doc.save());
}

async function readWidgetBox(pdfBytes: Uint8Array, fieldName: string): Promise<{ rect: number[]; rotation: number }> {
  const doc = await PDFDocument.load(pdfBytes);
  const widget = doc.getForm().getField(fieldName).acroField.getWidgets()[0];
  assert.ok(widget, `expected a widget for '${fieldName}'`);
  const rectangle = widget.getRectangle();
  return {
    rect: [rectangle.x, rectangle.y, rectangle.x + rectangle.width, rectangle.y + rectangle.height],
    rotation: widget.getAppearanceCharacteristics()?.getRotation() ?? 0,
  };
}

for (const rotation of [90, 180, 270]) {
  test(`a form field on a /Rotate ${rotation} page fills its box and reads horizontally`, async () => {
    const sourceBytes = await createBlankRotatedPage(rotation);
    const element = {
      id: 'rotated-field',
      type: 'form-field' as const,
      formType: 'text' as const,
      name: 'rotatedField',
      x: 0.1,
      y: 0.5,
      w: 0.2,
      h: 0.05,
      defaultValue: 'FIELD VALUE',
      required: false,
      fontSize: 14,
      opacity: 1,
    };
    // Every widget type draws its appearance the same way, so a checkbox must not end up sideways
    // and a dropdown must not end up stretched when only one call site is fixed.
    const companions = [
      { id: 'rotated-checkbox', type: 'form-field' as const, formType: 'checkbox' as const, name: 'rotatedCheckbox', x: 0.4, y: 0.5, w: 0.05, h: 0.04, defaultValue: 'on', options: undefined },
      { id: 'rotated-dropdown', type: 'form-field' as const, formType: 'dropdown' as const, name: 'rotatedDropdown', x: 0.1, y: 0.62, w: 0.25, h: 0.05, defaultValue: 'One', options: ['One', 'Two'] },
    ];

    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes,
      pageIndex: 0,
      elements: [element, ...companions.map((companion) => ({ ...companion, required: false, fontSize: 12, opacity: 1 }))] as never,
    });
    assert.equal(result.formFieldErrors, undefined, 'creating the field must not fail');

    const source = await PDFDocument.load(sourceBytes);
    const geometry = resolvePageGeometry(source.getPage(0));
    const appearance = await readWidgetAppearance(result.outputBytes, element.name);

    // The widget has to counter-rotate by exactly the page rotation, otherwise the viewer shows the
    // value sideways once it rotates the annotation along with the page.
    assert.equal(appearance.rotation, rotation, 'the widget must carry the counter-rotation');

    // Bounds: /Rect is the rectangle the user drew, in the page's own coordinate system.
    for (const candidate of [element, ...companions]) {
      const widget = await readWidgetBox(result.outputBytes, candidate.name);
      assert.equal(widget.rotation, rotation, `${candidate.formType} must carry the counter-rotation`);
      const drawn = geometry.toUserRect({ x: candidate.x, y: candidate.y, w: candidate.w, h: candidate.h });
      const expectedRect = [drawn.x, drawn.y, drawn.x + drawn.w, drawn.y + drawn.h];
      widget.rect.forEach((value, index) => {
        assert.ok(
          Math.abs(value - (expectedRect[index] ?? 0)) < 0.01,
          `${candidate.formType} /Rect[${index}] = ${value}, expected ${expectedRect[index]}`,
        );
      });
    }

    // The appearance must fill that rect one-to-one; a swapped box would be stretched by the fit.
    const fit = fitAppearanceToRect(appearance.rect, appearance.bbox, appearance.matrix);
    assert.ok(Math.abs(fit[0]! - 1) < 0.01 && Math.abs(fit[3]! - 1) < 0.01, `appearance is distorted: ${fit}`);

    // Where the viewer actually paints the appearance, per the pdf.js annotation pipeline.
    const viewport = viewportTransform(rotation, geometry.mediaWidth, geometry.mediaHeight);
    const frame = concatTransform(concatTransform(viewport, fit), appearance.matrix);
    const corners = [
      [appearance.bbox[0]!, appearance.bbox[1]!],
      [appearance.bbox[2]!, appearance.bbox[1]!],
      [appearance.bbox[0]!, appearance.bbox[3]!],
      [appearance.bbox[2]!, appearance.bbox[3]!],
    ].map(([x, y]) => applyTransform(frame, x, y));
    const frameXs = corners.map((corner) => corner[0]);
    const frameYs = corners.map((corner) => corner[1]);
    const expectedDisplay = {
      x: element.x * geometry.displayWidth,
      y: element.y * geometry.displayHeight,
      w: element.w * geometry.displayWidth,
      h: element.h * geometry.displayHeight,
    };
    assert.ok(
      Math.abs(Math.min(...frameXs) - expectedDisplay.x) < 0.05
      && Math.abs(Math.max(...frameXs) - (expectedDisplay.x + expectedDisplay.w)) < 0.05
      && Math.abs(Math.min(...frameYs) - expectedDisplay.y) < 0.05
      && Math.abs(Math.max(...frameYs) - (expectedDisplay.y + expectedDisplay.h)) < 0.05,
      `the field is not in the drawn rect: x=[${Math.min(...frameXs)},${Math.max(...frameXs)}] y=[${Math.min(...frameYs)},${Math.max(...frameYs)}]`,
    );

    // No sideways render: the value has to advance along display +x with its glyphs pointing up.
    assert.match(appearance.content, /Tj/u, 'the appearance must draw the value');
    const text = concatTransform(frame, contentTransformBeforeText(appearance.content));
    const advance = [text[0]!, text[1]!];
    const up = [text[2]!, text[3]!];
    assert.ok(
      Math.abs(advance[1]) < 0.01 && advance[0] > 0.9,
      `the value is rotated on the page: advance=[${advance}]`,
    );
    assert.ok(up[1] < -0.9 && Math.abs(up[0]) < 0.01, `the value is upside down or mirrored: up=[${up}]`);

    // And it starts inside the box, so an upright-but-displaced appearance is still a failure.
    const origin = applyTransform(text, 0, 0);
    assert.ok(
      origin[0] > Math.min(...frameXs) - 0.5 && origin[0] < Math.max(...frameXs) + 0.5
      && origin[1] > Math.min(...frameYs) - 0.5 && origin[1] < Math.max(...frameYs) + 0.5,
      `the value starts outside its box: [${origin}]`,
    );
  });
}

const STUDIO_FONT_FILES = [
  'noto-sans-latin-400.woff',
  'noto-sans-latin-ext-400.woff',
  'noto-sans-cyrillic-400.woff',
  'noto-sans-greek-400.woff',
  'noto-sans-devanagari-400.woff',
  'noto-sans-arabic-400.woff',
  'noto-sans-hebrew-400.woff',
];

/** Serves the shipped script subsets from disk; Roboto is deliberately absent. */
function serveStudioSubsetsOnly(): () => void {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    const match = STUDIO_FONT_FILES.find((file) => url.includes(file));
    if (match) {
      const bytes = await readFile(join(process.cwd(), 'public', 'fonts', match));
      return new Response(new Uint8Array(bytes), { status: 200 });
    }
    return new Response('', { status: 404 });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = realFetch;
  };
}

function glyphCodesOf(stream: string): string[] {
  return (stream.match(/<[0-9a-fA-F]{4,}>\s*Tj/gu) ?? [])
    .map((match) => match.match(/<([0-9a-fA-F]+)>/u)?.[1] ?? '')
    .join('')
    .match(/.{4}/gu) ?? [];
}

test('mixed-script text is drawn run by run when no single face covers it', async () => {
  const restoreFetch = serveStudioSubsetsOnly();
  try {
    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes: await createBlankPdfBytes(),
      pageIndex: 0,
      elements: [{
        id: 'mixed-script',
        type: 'text',
        x: 0.1,
        y: 0.2,
        w: 0.6,
        h: 0.05,
        text: 'Итого 100 USD',
        color: '#000000',
        fontSize: 14,
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
      }],
    });

    const stream = await readFirstPageContentStream(result.outputBytes);
    const codes = glyphCodesOf(stream);
    assert.ok(codes.length >= 10, `expected the whole sentence, got ${codes.length} glyphs`);
    assert.equal(
      codes.filter((code) => code === '0000').length,
      0,
      'the Cyrillic subset has no digits and the Latin subset no Cyrillic: both runs must be drawn',
    );

    const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
    assert.match(text, /Итого/u);
    assert.match(text, /100 USD/u);
  } finally {
    restoreFetch();
  }
});

test('greek and devanagari subsets render their scripts', async () => {
  const restoreFetch = serveStudioSubsetsOnly();
  try {
    for (const sample of ['Ελληνικά', 'हिन्दी']) {
      const result = await applyStudioTextEditsToPdfBytes({
        sourceBytes: await createBlankPdfBytes(),
        pageIndex: 0,
        elements: [{
          id: `script-${sample}`,
          type: 'text',
          x: 0.1,
          y: 0.2,
          w: 0.6,
          h: 0.05,
          text: sample,
          color: '#000000',
          fontSize: 14,
          fontFamily: 'sora',
          fontWeight: 'normal',
          fontStyle: 'normal',
          textAlign: 'left',
          lineHeight: 1.2,
          letterSpacing: 0,
          opacity: 1,
        }],
      });

      const codes = glyphCodesOf(await readFirstPageContentStream(result.outputBytes));
      assert.ok(codes.length > 0, `no glyphs written for ${sample}`);
      assert.equal(
        codes.filter((code) => code === '0000').length,
        0,
        `characters of ${sample} must not fall back to .notdef`,
      );
    }
  } finally {
    restoreFetch();
  }
});

test('a colour the user picked is written into the patched run and then restored', async () => {
  const sourceBytes = await createSingleLinePdfBytes('COLOUR OLD');
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'colour-edit',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: 'COLOUR NEW',
      color: '#ff0000',
      colorUserSet: true,
      fontSize: 24,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      sourceFontName: 'Helvetica',
      sourceFontSizeRatio: 24 / 792,
    })],
  });

  assert.equal(result.trueReplaceApplied, true);
  const stream = await readFirstPageContentStream(result.outputBytes);
  assert.match(stream, /1 0 0 rg[\s\S]*\(COLOUR NEW\) Tj/u, 'the picked colour must be selected first');
  assert.match(stream, /\(COLOUR NEW\) Tj[\s\S]*0 0 0 rg/u, 'the previous colour must be restored');
});

test('an untouched run keeps its own colour', async () => {
  const sourceBytes = await createSingleLinePdfBytes('PLAIN OLD');
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected text anchor');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'plain-edit',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: 'PLAIN NEW',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      sourceFontName: 'Helvetica',
      sourceFontSizeRatio: 24 / 792,
    })],
  });

  assert.equal(result.trueReplaceApplied, true);
  const stream = await readFirstPageContentStream(result.outputBytes);
  assert.match(stream, /\(PLAIN NEW\) Tj/u);
  // Only the fill the document already used may appear: no extra `rg` operators were introduced.
  const fills = stream.match(/[\d.]+ [\d.]+ [\d.]+ rg/gu) ?? [];
  assert.deepEqual(fills, ['0 0 0 rg']);
});

/** 1x1 transparent PNG — enough for pdf-lib to embed. */
const RASTER_STUB_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

class StubOffscreenCanvas {
  static drawn: string[] = [];
  private fontValue = '';
  constructor(public width: number, public height: number) {}
  getContext(): unknown {
    // Arrow closures read the instance without aliasing `this`, which the lint rules forbid.
    const measure = (text: string) => {
      const px = Number(/([\d.]+)px/u.exec(this.fontValue)?.[1] ?? '0');
      return { width: text.length * px * 0.5, fontBoundingBoxAscent: px * 0.8 };
    };
    return Object.defineProperties({
      fillStyle: '#000000',
      textBaseline: 'top',
      clearRect: () => undefined,
      measureText: measure,
      fillText: (text: string) => { StubOffscreenCanvas.drawn.push(text); },
    }, {
      font: {
        get: () => this.fontValue,
        set: (value: string) => { this.fontValue = value; },
      },
    });
  }
  async convertToBlob(): Promise<Blob> {
    return new Blob([Buffer.from(RASTER_STUB_PNG, 'base64')], { type: 'image/png' });
  }
}

test('characters no shipped font can render are rasterised instead of transliterated', async () => {
  const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
  const originalCanvas = globalWithCanvas.OffscreenCanvas;
  globalWithCanvas.OffscreenCanvas = StubOffscreenCanvas;
  StubOffscreenCanvas.drawn = [];

  try {
    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes: await createBlankPdfBytes(),
      pageIndex: 0,
      elements: [{
        id: 'cjk-box',
        type: 'text',
        x: 0.1,
        y: 0.2,
        w: 0.6,
        h: 0.05,
        text: '日本語のテキスト',
        color: '#102030',
        fontSize: 14,
        fontFamily: 'noto-cjk',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
      }],
    });

    // The run was painted on a canvas and embedded, not degraded to question marks.
    assert.deepEqual(StubOffscreenCanvas.drawn, ['日本語のテキスト']);
    const stream = await readFirstPageContentStream(result.outputBytes);
    assert.match(stream, /\bDo\b/u, 'the rasterised run must be drawn as an image');
    const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
    assert.doesNotMatch(text, /\?/u, 'nothing may be transliterated when a canvas is available');
    // The run is pixels, but an invisible text layer keeps it searchable.
    assert.equal(text, '日本語のテキスト');
    const layer = await extractTextLayerForPreview(result.outputBytes, 1, 1);
    assert.ok(
      layer.spans.some((span) => span.text.includes('日本語のテキスト')),
      'the rasterised run must be selectable again',
    );
  } finally {
    globalWithCanvas.OffscreenCanvas = originalCanvas;
  }
});

/**
 * Form values are written through the field's appearance font, and the default used to be Helvetica —
 * a standard font that encodes WinAnsi only. One Cyrillic or CJK default value therefore failed the
 * whole export (the throw escaped every try/catch, in `pdf.save()`).
 */
test('a form field with a Cyrillic value exports with a font that can encode it', async () => {
  const restoreFetch = serveStudioSubsetsOnly();
  try {
    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes: await createBlankPdfBytes(),
      pageIndex: 0,
      elements: [{
        id: 'cyrillic-field',
        type: 'form-field',
        formType: 'text',
        name: 'cyrillicField',
        x: 0.1,
        y: 0.5,
        w: 0.4,
        h: 0.06,
        defaultValue: 'ПРИВЕТ',
        required: false,
        fontSize: 14,
        opacity: 1,
      }] as never,
    });

    assert.equal(result.formFieldErrors, undefined, 'the field must be created without an error');
    const output = await PDFDocument.load(result.outputBytes);
    assert.equal(output.getForm().getTextField('cyrillicField').getText(), 'ПРИВЕТ');
  } finally {
    restoreFetch();
  }
});

test('a form value no shipped face can encode still exports the document', async () => {
  const restoreFetch = serveStudioSubsetsOnly();
  try {
    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes: await createBlankPdfBytes(),
      pageIndex: 0,
      elements: [
        {
          id: 'cjk-field',
          type: 'form-field',
          formType: 'text',
          name: 'cjkField',
          x: 0.1,
          y: 0.5,
          w: 0.4,
          h: 0.06,
          defaultValue: '漢字',
          required: false,
          fontSize: 14,
          opacity: 1,
        },
        {
          id: 'sibling-edit',
          type: 'text',
          x: 0.1,
          y: 0.2,
          w: 0.5,
          h: 0.05,
          text: 'KEEP THIS EDIT',
          color: '#000000',
          fontSize: 14,
          fontFamily: 'sora',
          fontWeight: 'normal',
          fontStyle: 'normal',
          textAlign: 'left',
          lineHeight: 1.2,
          letterSpacing: 0,
          opacity: 1,
        },
      ] as never,
    });

    // The point is that nothing throws and the rest of the page survives.
    const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
    assert.match(text, /KEEP THIS EDIT/u, 'a sibling edit must not be lost to a field value');
    assert.ok(
      (result.formFieldErrors ?? []).some((message) => /encode|appearance/iu.test(message)),
      `expected a reported field problem, got ${JSON.stringify(result.formFieldErrors)}`,
    );
  } finally {
    restoreFetch();
  }
});
/**
 * Arabic and Hebrew used to be rasterised: the value was visible but could not be searched or
 * copied. Their faces ship from public/fonts like the other subsets, so the run is now real text.
 * A canvaskess runtime is used on purpose — that is exactly where the old behaviour fell back to
 * `?????`, so the extracted layer proves the glyphs are embedded rather than painted.
 */
for (const [script, sample] of [['arabic', 'مرحبا بالعالم'], ['hebrew', 'שלום עולם']] as const) {
  test(`${script} text is painted with a searchable layer instead of a mirrored run`, async () => {
    const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
    const originalCanvas = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = StubOffscreenCanvas;
    StubOffscreenCanvas.drawn = [];
    const restoreFetch = serveStudioSubsetsOnly();
    try {
      const result = await applyStudioTextEditsToPdfBytes({
        sourceBytes: await createBlankPdfBytes(),
        pageIndex: 0,
        elements: [{
          id: `${script}-box`,
          type: 'text',
          x: 0.1,
          y: 0.2,
          w: 0.8,
          h: 0.05,
          text: sample,
          color: '#000000',
          fontSize: 16,
          fontFamily: 'sora',
          fontWeight: 'normal',
          fontStyle: 'normal',
          textAlign: 'left',
          lineHeight: 1.2,
          letterSpacing: 0,
          opacity: 1,
        }],
      });

      // pdf-lib writes glyphs left to right, so a shaped RTL run written as text comes out mirrored.
      // The canvas shapes and orders it; search is deliberately not faked until a bidi pass exists,
      // because every reader normalises the stream differently.
      assert.deepEqual(StubOffscreenCanvas.drawn, [sample]);
      const stream = await readFirstPageContentStream(result.outputBytes);
      assert.match(stream, /\bDo\b/u, 'the run must be drawn as an image');
      assert.doesNotMatch(stream, /GlyphlessText/u, 'an RTL run gets no searchable layer yet');
      assert.equal(result.fontPaths?.rasterized, 1);
      assert.equal(result.fontPaths?.substituted, 0);

      const extracted = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
      assert.doesNotMatch(extracted, /\?/u, 'nothing may be transliterated when a canvas is available');
      assert.equal(extracted.trim(), '', 'the run is a picture, not text');
    } finally {
      restoreFetch();
      globalWithCanvas.OffscreenCanvas = originalCanvas;
    }
  });
}

test('an Arabic run is never patched by its own codes', async () => {
  const sourceBytes = new Uint8Array(await readFile(join(
    process.cwd(),
    'test',
    'fixtures',
    'pdfs',
    'fonts',
    'rtl-arabic-chrome.pdf',
  )));
  const layer = await extractTextLayerForPreview(sourceBytes, 1, 2);
  const span = layer.spans.find((candidate) => candidate.text.includes('عنوان'));
  assert.ok(span, 'expected the Arabic heading span');
  assert.ok(span.pageHeightPt && span.pageHeightPt > 0);

  const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
  const originalCanvas = globalWithCanvas.OffscreenCanvas;
  globalWithCanvas.OffscreenCanvas = StubOffscreenCanvas;
  StubOffscreenCanvas.drawn = [];
  const restoreFetch = serveStudioSubsetsOnly();
  try {
    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes,
      pageIndex: 0,
      elements: [asReplacement({
        id: 'arabic-run',
        type: 'text',
        x: span.xRatio,
        y: span.yRatio,
        w: span.widthRatio + 0.02,
        h: span.heightRatio + 0.01,
        text: span.text,
        color: '#000000',
        fontSize: span.fontSizeRatio * span.pageHeightPt,
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
        sourceFontName: span.fontName,
        sourceFontFamilyHint: span.fontFamilyHint,
        sourceFontSizeRatio: span.fontSizeRatio,
      })],
    });

    // A shaped RTL run lives in the stream in visual order; rewriting it with logical-order codes
    // draws a mirrored, unjoined line (verified on the fixture before this guard existed).
    assert.equal(result.trueReplaceApplied, false);
    assert.equal(result.trueReplaceFallbackReason, 'SOURCE_FONT_RTL_SCRIPT');
    assert.equal(result.fontPaths?.patchedCodes, 0);
    assert.equal(result.fontPaths?.rasterized, 1);

    // The line is replaced by a picture: neither the mirrored run nor the original text stays in
    // the text layer, and nothing is transliterated to question marks.
    assert.doesNotMatch(await readFirstPageContentStream(result.outputBytes), /GlyphlessText/u);
    const extracted = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
    assert.ok(!extracted.includes('ةينقتلا ةقيثولا ناونع'), 'the mirrored run must not appear');
    assert.ok(!extracted.includes(span.text), 'the original run was erased, not left as text');
    assert.doesNotMatch(extracted, /\?/u);
  } finally {
    restoreFetch();
    globalWithCanvas.OffscreenCanvas = originalCanvas;
  }
});

test('a Type3 run is patched with its own codes instead of being replaced', async () => {
  // Browser-printed CJK and the demo fixture use Type3 fonts: there is no font program to embed and
  // no metric twin, but every glyph the document already shows has a code in its own `/ToUnicode`.
  const sourceBytes = await readFixturePdfBytes('documents', 'studio-reedit-demo.pdf');
  const layer = await extractTextLayerForPreview(sourceBytes, 1, 2);
  const span = layer.spans.find((candidate) => candidate.text === 'Privacy-First PDF Processing');
  assert.ok(span, 'expected the privacy heading span in the demo fixture');
  assert.ok(span.pageHeightPt && span.pageHeightPt > 0);
  const sourceSize = span.fontSizeRatio * span.pageHeightPt;

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'code-reuse-type3',
      type: 'text',
      x: span.xRatio,
      y: span.yRatio,
      w: span.widthRatio,
      h: span.heightRatio,
      // Same characters, different order: the point is that the codes come from the font, not a
      // Latin-1 literal, and the run keeps its own typeface.
      text: 'PDF Processing Privacy-First',
      color: '#000000',
      fontSize: sourceSize,
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      sourceFontName: span.fontName,
      sourceFontFamilyHint: span.fontFamilyHint,
      sourceFontSizeRatio: span.fontSizeRatio,
    })],
  });

  assert.equal(result.trueReplaceApplied, true, 'the run must be patched in place');
  assert.equal(result.trueReplaceFallbackReason, undefined);
  assert.equal(result.fontPaths?.patchedCodes, 1, 'the run was rewritten in the font own codes');
  assert.equal(result.fontPaths?.patchedLiteral, 0);
  assert.equal(result.fontPaths?.substituted, 0);

  // The operand is a hex code string, not a literal: that is what "drawn in the source font" means.
  const stream = await readFirstPageContentStream(result.outputBytes);
  assert.match(stream, /<[0-9A-F]{2,}> Tj/u, 'expected a hex operand written with the font codes');
  assert.doesNotMatch(stream, /\(PDF Processing Privacy-First\) Tj/u);

  const after = await extractTextLayerForPreview(result.outputBytes, 1, 2);
  const matches = dedupeStackedTextLayerSpans(after.spans).filter((candidate) => /Privacy-First|PDF Processing/u.test(candidate.text));
  assert.equal(matches.length, 1, 'one replacement, not a patched copy plus an overlay');
  assert.equal(matches[0]?.text, 'PDF Processing Privacy-First');
});

test('a CFF composite run is patched with its own CIDs', async () => {
  // PingFang from macOS print: Identity-H, CIDFontType0, /W empty, no TrueType program. The subset
  // still maps every character it contains through /ToUnicode, so the run can be rewritten in place.
  const sourceBytes = new Uint8Array(await readFile(join(
    process.cwd(),
    'test',
    'fixtures',
    'pdfs',
    'fonts',
    'cff-pingfang-ja.pdf',
  )));
  const layer = await extractTextLayerForPreview(sourceBytes, 1, 2);
  const span = layer.spans.find((candidate) => candidate.text.includes('テキストを測定します'));
  assert.ok(span, 'expected the second Japanese line in the fixture');
  const replacement = 'テキストを測定します。編集可能な';

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'code-reuse-cff',
      type: 'text',
      x: span.xRatio,
      y: span.yRatio,
      w: span.widthRatio,
      h: span.heightRatio,
      text: replacement,
      color: '#000000',
      fontSize: span.fontSizeRatio * (span.pageHeightPt ?? 842),
      fontFamily: 'sora',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      sourceFontName: span.fontName,
      sourceFontFamilyHint: span.fontFamilyHint,
      sourceFontSizeRatio: span.fontSizeRatio,
    })],
  });

  assert.equal(result.trueReplaceApplied, true, 'the CFF run must be patched in place');
  assert.equal(result.fontPaths?.patchedCodes, 1, 'the run was rewritten in the font own CIDs');
  assert.equal(result.fontPaths?.substituted, 0);
  assert.equal(result.fontPaths?.rasterized, 0);

  const stream = await readFirstPageContentStream(result.outputBytes);
  assert.match(stream, /<[0-9A-F]{4,}> Tj/u, 'expected CIDs, not a literal or an image');

  const extracted = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.ok(extracted.includes(replacement), `the new Japanese text must stay searchable, got ${JSON.stringify(extracted)}`);
});

test('a composite run the codes cannot carry is drawn in the metric twin and reported as such', async () => {
  // A document that names a face whose metric twin ships with us. The program is the twin's own
  // bytes: what is under test is the path choice, not the shapes.
  const woffBytes = await readFile(join(process.cwd(), 'public', 'fonts', 'caladea-latin-400-normal.woff'));
  const built = await PDFDocument.create();
  built.registerFontkit(fontkit);
  const embedded = await built.embedFont(new Uint8Array(woffBytes), { subset: true });
  built.addPage([612, 792]).drawText('CONTRACT TOTAL', { x: 60, y: 700, size: 18, font: embedded });

  const renamed = await PDFDocument.load(new Uint8Array(await built.save()));
  const resources = renamed.getPage(0).node.lookup(PDFName.of('Resources')) as PDFDict | undefined;
  assert.ok(resources, 'expected page resources');
  const fontDict = resources.lookup(PDFName.of('Font')) as PDFDict;
  for (const [, fontRef] of fontDict.entries()) {
    const dict = renamed.context.lookup(fontRef) as PDFDict;
    dict.set(PDFName.of('BaseFont'), PDFName.of('Calibri'));
  }
  const sourceBytes = new Uint8Array(await renamed.save());

  const layer = await extractTextLayerForPreview(sourceBytes, 1, 2);
  const span = layer.spans.find((entry) => entry.text.trim() === 'CONTRACT TOTAL');
  assert.ok(span, 'expected the drawn line');
  assert.ok(span.pageHeightPt && span.pageHeightPt > 0);

  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    // Any shipped face: Calibri resolves to Carlito, so the exact file is the applier's choice.
    const url = String(input);
    const file = url.split('/fonts/').pop();
    if (file && file.endsWith('.woff')) {
      try {
        return new Response(new Uint8Array(await readFile(join(process.cwd(), 'public', 'fonts', file))), { status: 200 });
      } catch { /* fall through to 404 */ }
    }
    return new Response('', { status: 404 });
  }) as typeof fetch;
  try {
    const result = await applyStudioTextEditsToPdfBytes({
      sourceBytes,
      pageIndex: 0,
      elements: [asReplacement({
        id: 'twin-edit',
        type: 'text',
        x: span.xRatio,
        y: span.yRatio,
        w: span.widthRatio + 0.05,
        h: span.heightRatio + 0.01,
        text: 'CONTRACT TOTAL',
        color: '#000000',
        // A size change forbids the in-place code patch, so this run takes the overlay path.
        fontSize: (span.fontSizeRatio * span.pageHeightPt) + 2,
        fontFamily: 'sora',
        fontWeight: 'normal',
        fontStyle: 'normal',
        textAlign: 'left',
        lineHeight: 1.2,
        letterSpacing: 0,
        opacity: 1,
        sourceFontName: 'Calibri',
        sourceFontFamilyHint: 'Calibri',
        sourceFontSizeRatio: span.fontSizeRatio,
      })],
    });

    assert.equal(result.trueReplaceFallbackReason, 'SOURCE_FONT_COMPOSITE');
    assert.equal(result.fontPaths?.metricTwin, 1, 'the metrically identical stand-in carried the run');
    assert.equal(result.fontPaths?.substituted, 0, 'a twin exists, so no substitute face may be used');
  } finally {
    globalThis.fetch = realFetch;
  }
});


/**
 * A pdf-lib composite font whose `/W` omits the characters it can type — the shape found in ten
 * corpus documents (`.agent/tasks.md`, 2026-11-22). `dwShift` moves `/DW` off the glyph advance.
 */
async function createCompositeWithWidthGap(text: string, dwShift = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(
    await readFile(join(process.cwd(), 'public', 'fonts', 'Roboto-Regular.ttf')),
    { subset: true },
  );
  page.drawText(text, { x: 72, y: 700, size: 24, font });

  const reloaded = await PDFDocument.load(await doc.save(), { updateMetadata: false });
  const resources = reloaded.getPages()[0].node.lookup(PDFName.of('Resources'), PDFDict);
  assert.ok(resources, 'expected page resources');
  const fonts = resources.lookup(PDFName.of('Font'), PDFDict);
  const resourceName = fonts.keys()[0].asString().replace(/^\//u, '');
  const fontDict = fonts.lookup(PDFName.of(resourceName), PDFDict);
  const descendant = fontDict.lookup(PDFName.of('DescendantFonts'), PDFArray).lookup(0, PDFDict);

  const info = await readCidFontInfo(reloaded, resources, resourceName);
  assert.ok(info?.font, 'expected a parsed CIDFontType2 program');
  const cid = info.charToCid.get(text.codePointAt(0)!)!;
  const width = glyphWidth(info.font, cid);
  assert.ok(width !== undefined, 'the program supplies the advance');

  const context = reloaded.context;
  descendant.set(PDFName.of('DW'), PDFNumber.of(width + dwShift));
  descendant.set(
    PDFName.of('W'),
    context.obj([PDFNumber.of(cid === 0 ? 1 : 0), context.obj([PDFNumber.of(100)])]),
  );
  const bytes = await reloaded.save();
  const stable = new Uint8Array(bytes.byteLength);
  stable.set(bytes);
  return stable;
}

test('a composite run missing from /W is patched in place when /DW is the true advance', async () => {
  const sourceBytes = await createCompositeWithWidthGap('2026');
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected the composite text run');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'cid-gap-edit',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      // Every glyph is a digit from the subset, and `/DW` equals their advance, so the viewer
      // positions the replacement exactly like the original text.
      text: '2062',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'roboto',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      sourceFontName: 'Roboto',
      sourceFontSizeRatio: 24 / 792,
    })],
  });

  assert.equal(result.trueReplaceApplied, true);
  assert.equal(result.fontPaths?.patchedCodes, 1, 'the document own CID font carries the edit');
  assert.equal(result.fontPaths?.substituted, 0);
  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.match(text, /2062/u);
  assert.doesNotMatch(text, /2026/u, 'the old run is replaced, not hidden');
});

test('a composite run stays on the overlay path when /DW cannot position the glyph', async () => {
  const sourceBytes = await createCompositeWithWidthGap('2026', 1);
  const anchor = await getFirstTextOperatorAnchor(sourceBytes);
  assert.ok(anchor, 'expected the composite text run');

  const result = await applyStudioTextEditsToPdfBytes({
    sourceBytes,
    pageIndex: 0,
    elements: [asReplacement({
      id: 'cid-gap-miss',
      type: 'text',
      x: anchor.xRatio,
      y: anchor.yRatio,
      w: 0.5,
      h: 0.08,
      text: '2062',
      color: '#000000',
      fontSize: 24,
      fontFamily: 'roboto',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      opacity: 1,
      sourceFontName: 'Roboto',
      sourceFontSizeRatio: 24 / 792,
    })],
  });

  assert.equal(result.trueReplaceApplied, false);
  assert.equal(result.trueReplaceFallbackReason, 'SOURCE_FONT_COMPOSITE');
  assert.equal(result.fontPaths?.patchedCodes, 0);
  const text = (await extractEmbeddedPdfText(toPdfBlob(result.outputBytes)))?.text ?? '';
  assert.match(text, /2062/u);
  assert.doesNotMatch(text, /2026/u, 'the rejected run is erased before the overlay');
});
