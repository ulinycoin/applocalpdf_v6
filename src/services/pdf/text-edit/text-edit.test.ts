import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOriginalRect, resolveTargetRect, textElementMovedFromOriginal } from './original-rect';
import {
  collectOperatorsForRedaction,
  collectOperatorsInRect,
  estimateOperatorWidthPt,
  removeOperatorsFromContent,
} from './stream-redaction';
import { parsePdfTextOperators } from '../pdf-content-stream-parser';
import { filterTextLayerSpansByEditedElements, dedupeStackedTextLayerSpans } from './span-filter';
import { resolveTypographyFromElement, resolveFontSizeFromElement } from './font-resolve';

test('buildOriginalRect copies merged line bounds', () => {
  const rect = buildOriginalRect({ left: 0.1, top: 0.2, width: 0.3, height: 0.04 });
  assert.deepEqual(rect, { x: 0.1, y: 0.2, w: 0.3, h: 0.04 });
});

test('resolveTargetRect prefers originalRect over live position', () => {
  const rect = resolveTargetRect({
    x: 0.5,
    y: 0.5,
    w: 0.2,
    h: 0.05,
    originalRect: { x: 0.1, y: 0.2, w: 0.3, h: 0.04 },
  });
  assert.deepEqual(rect, { x: 0.1, y: 0.2, w: 0.3, h: 0.04 });
});

test('textElementMovedFromOriginal detects position drift', () => {
  assert.equal(textElementMovedFromOriginal({
    type: 'text',
    x: 0.1001,
    y: 0.2,
    originalRect: { x: 0.1, y: 0.2, w: 0.3, h: 0.04 },
  }), false);
  assert.equal(textElementMovedFromOriginal({
    type: 'text',
    x: 0.2,
    y: 0.2,
    originalRect: { x: 0.1, y: 0.2, w: 0.3, h: 0.04 },
  }), true);
});

test('removeOperatorsFromContent strips selected text operators', () => {
  const content = 'q BT 72 700 Td /F1 24 Tf (Hello) Tj ET Q';
  const operators = parsePdfTextOperators(content);
  assert.equal(operators.length, 1);
  const updated = removeOperatorsFromContent(content, operators);
  assert.doesNotMatch(updated, /Hello/u);
  assert.equal(parsePdfTextOperators(updated).length, 0);
});

test('collectOperatorsForRedaction keeps operators on one baseline only', () => {
  const topLine = 'BT 72 700 Td /F1 24 Tf (TOP LINE) Tj ET';
  const bottomLine = 'BT 72 640 Td /F1 24 Tf (BOTTOM LINE) Tj ET';
  const content = `${topLine}\n${bottomLine}`;
  const operators = parsePdfTextOperators(content);
  const decodedByStream = [{ index: 0, content, operators }];
  const topOperator = operators.find((operator) => operator.textSegments.join('').includes('TOP'));
  assert.ok(topOperator);

  const matches = collectOperatorsForRedaction({
    decodedByStream,
    pageWidth: 612,
    pageHeight: 792,
    rect: { x: 0.1, y: 0.114, w: 0.6, h: 0.08 },
    anchorOperator: topOperator,
    fontSizeRatio: 0.03,
  });

  assert.equal(matches.length, 1);
  assert.match(matches[0]?.operator.textSegments.join(''), /TOP LINE/u);
});

test('collectOperatorsForRedaction ignores a line whose baseline is above the rect', () => {
  const above = 'BT /F1 12 Tf 100 712 Td (ABOVE) Tj ET';
  const target = 'BT /F1 12 Tf 150 700 Td (TARGET) Tj ET';
  const content = `${above}\n${target}`;
  const operators = parsePdfTextOperators(content);
  const decodedByStream = [{ index: 0, content, operators }];

  // Rect spans y 694..706 in PDF points, so only the baseline at 700 belongs to it.
  const matches = collectOperatorsForRedaction({
    decodedByStream,
    pageWidth: 612,
    pageHeight: 792,
    rect: { x: 0.1, y: 0.1086, w: 0.4, h: 0.01515 },
    fontSizeRatio: 0.03,
  });

  assert.equal(matches.length, 1);
  assert.match(matches[0]?.operator.textSegments.join(''), /TARGET/u);
});

test('collectOperatorsForRedaction removes nothing when no baseline is inside the rect', () => {
  const content = 'BT /F1 12 Tf 100 700 Td (ABOVE) Tj ET';
  const operators = parsePdfTextOperators(content);
  const decodedByStream = [{ index: 0, content, operators }];

  const matches = collectOperatorsForRedaction({
    decodedByStream,
    pageWidth: 612,
    pageHeight: 792,
    rect: { x: 0.1, y: 0.16, w: 0.4, h: 0.02 },
    fontSizeRatio: 0.03,
  });

  assert.equal(matches.length, 0);
});

test('collectOperatorsInRect finds operator inside target bbox', () => {
  const content = 'BT 72 700 Td /F1 24 Tf (Hello) Tj ET';
  const operators = parsePdfTextOperators(content);
  const decodedByStream = [{ index: 0, content, operators }];
  const matches = collectOperatorsInRect({
    decodedByStream,
    pageWidth: 612,
    pageHeight: 792,
    rect: { x: 0.1, y: 0.11, w: 0.4, h: 0.08 },
  });
  assert.equal(matches.length, 1);
});

test('dedupeStackedTextLayerSpans keeps newest overlay at same column', () => {
  const spans = [
    { id: 'old', text: 'Privacy-First PDF Processing', xRatio: 0.147, yRatio: 0.166, widthRatio: 0.34, heightRatio: 0.019 },
    { id: 'new', text: 'Privacy-First true PDF Processing', xRatio: 0.147, yRatio: 0.172, widthRatio: 0.36, heightRatio: 0.019 },
  ];
  const deduped = dedupeStackedTextLayerSpans(spans);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0]?.id, 'new');
});

test('dedupeStackedTextLayerSpans keeps longer edit when baselines coincide', () => {
  const spans = [
    { id: 'old', text: 'Privacy-First PDF Processing', xRatio: 0.147, yRatio: 0.16571969, widthRatio: 0.34, heightRatio: 0.019 },
    { id: 'new', text: 'Privacy-First true PDF Processing', xRatio: 0.147, yRatio: 0.16571969, widthRatio: 0.36, heightRatio: 0.020 },
  ];
  const deduped = dedupeStackedTextLayerSpans(spans);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0]?.id, 'new');
});

test('filterTextLayerSpansByEditedElements hides spans covered by edited regions', () => {
  const spans = [
    { id: 'a', text: 'Hello', xRatio: 0.1, yRatio: 0.2, widthRatio: 0.1, heightRatio: 0.03 },
    { id: 'b', text: 'Footer', xRatio: 0.1, yRatio: 0.8, widthRatio: 0.1, heightRatio: 0.03 },
  ];
  const filtered = filterTextLayerSpansByEditedElements(spans, [{
    type: 'text',
    originalRect: { x: 0.08, y: 0.18, w: 0.2, h: 0.06 },
  }]);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]?.id, 'b');
});

test('resolveTypographyFromElement preserves bold italic from source font name', () => {
  const typography = resolveTypographyFromElement({
    id: 't1',
    type: 'text',
    x: 0.1,
    y: 0.2,
    w: 0.3,
    h: 0.04,
    text: 'Sample',
    color: '#000000',
    fontSize: 12,
    fontFamily: 'times',
    fontWeight: 'bold',
    fontStyle: 'italic',
    textAlign: 'left',
    opacity: 1,
    sourceFontName: 'Times-BoldItalic',
    sourceFontFamilyHint: 'Times New Roman',
  });
  assert.equal(typography.fontFamily, 'times');
  assert.equal(typography.fontWeight, 'bold');
  assert.equal(typography.fontStyle, 'italic');
});

test('resolveTypographyFromElement prefers user font settings over source metadata', () => {
  const typography = resolveTypographyFromElement({
    id: 't2',
    type: 'text',
    x: 0.1,
    y: 0.2,
    w: 0.3,
    h: 0.04,
    text: 'Sample',
    color: '#000000',
    fontSize: 12,
    fontFamily: 'mono',
    fontWeight: 'normal',
    fontStyle: 'normal',
    textAlign: 'left',
    opacity: 1,
    sourceFontName: 'Times-BoldItalic',
    sourceFontFamilyHint: 'Times New Roman',
  });
  assert.equal(typography.fontFamily, 'mono');
  assert.equal(typography.fontWeight, 'normal');
  assert.equal(typography.fontStyle, 'normal');
});

test('resolveFontSizeFromElement prefers user font size when changed in settings', () => {
  assert.equal(resolveFontSizeFromElement({
    id: 't3',
    type: 'text',
    x: 0.1,
    y: 0.2,
    w: 0.3,
    h: 0.04,
    text: 'Sample',
    color: '#000000',
    fontSize: 24,
    fontFamily: 'sora',
    fontWeight: 'normal',
    fontStyle: 'normal',
    textAlign: 'left',
    opacity: 1,
    sourceFontSizeRatio: 0.018,
  }, 842), 24);
  assert.ok(Math.abs(resolveFontSizeFromElement({
    id: 't4',
    type: 'text',
    x: 0.1,
    y: 0.2,
    w: 0.3,
    h: 0.04,
    text: 'Sample',
    color: '#000000',
    fontSize: 15.16,
    fontFamily: 'sora',
    fontWeight: 'normal',
    fontStyle: 'normal',
    textAlign: 'left',
    opacity: 1,
    sourceFontSizeRatio: 0.018,
  }, 842) - 15.156) < 0.01);
});

test('estimateOperatorWidthPt counts full-width scripts as one em and Latin as half', () => {
  const [latin] = parsePdfTextOperators('BT 72 700 Td /F1 10 Tf (AB) Tj ET');
  const [cjk] = parsePdfTextOperators('BT 72 700 Td /F1 10 Tf (日本語) Tj ET');
  assert.ok(latin);
  assert.ok(cjk);

  assert.equal(estimateOperatorWidthPt(latin), 10);
  assert.equal(estimateOperatorWidthPt(cjk), 30);
  assert.equal(estimateOperatorWidthPt({ ...latin, fontSize: undefined }), 0);
});

test('estimateOperatorWidthPt uses real glyph widths for two-byte Identity-H text', () => {
  const [operator] = parsePdfTextOperators('BT 72 700 Td /FNT0 10 Tf <005300480050> Tj ET');
  assert.ok(operator);
  const widths = {
    twoByte: true,
    widths: new Map([
      [0x53, 600],
      [0x48, 400],
      [0x50, 500],
    ]),
    defaultWidth: 1000,
  };
  // Three glyphs, not six bytes: 1500/1000 em at 10 pt.
  assert.equal(estimateOperatorWidthPt(operator, widths), 15);
});

test('collectOperatorsInRect keeps a two-byte word that ends before the rect', () => {
  // Eight glyphs of Identity-H text at 10 pt, real width 40 pt: the old byte-counting estimate
  // claimed 80 pt and swallowed the whole word into a rect starting 76 pt away.
  const content = 'BT 400 700 Td /FNT0 10 Tf <00530048005000530048005000530048> Tj ET';
  const operators = parsePdfTextOperators(content);
  const widths = new Map([['FNT0', {
    twoByte: true,
    widths: new Map<number, number>(),
    defaultWidth: 500,
  }]]);
  const decodedByStream = [{ index: 0, content, operators }];

  const far = collectOperatorsInRect({
    decodedByStream,
    pageWidth: 612,
    pageHeight: 792,
    rect: { x: 0.777, y: 0.1, w: 0.05, h: 0.03 },
    fontWidthsByResource: widths,
  });
  assert.equal(far.length, 0);

  const overlapping = collectOperatorsInRect({
    decodedByStream,
    pageWidth: 612,
    pageHeight: 792,
    rect: { x: 0.7, y: 0.1, w: 0.05, h: 0.03 },
    fontWidthsByResource: widths,
  });
  assert.equal(overlapping.length, 1);
});

test('a whole line drawn as one Tj is found when the rect starts inside it', () => {
  const content = 'BT 72 700 Td /F1 24 Tf (mail: a.b@example.com) Tj ET';
  const operators = parsePdfTextOperators(content);
  const decodedByStream = [{ index: 0, content, operators }];

  const matches = collectOperatorsInRect({
    decodedByStream,
    pageWidth: 612,
    pageHeight: 792,
    rect: { x: 0.3, y: 0.11, w: 0.15, h: 0.03 },
  });

  assert.equal(matches.length, 1);
  assert.doesNotMatch(removeOperatorsFromContent(content, [matches[0]!.operator]), /example\.com/u);
});

test('a line that ends left of the rect is not pulled in by its extent', () => {
  const content = 'BT 72 700 Td /F1 24 Tf (Short line) Tj ET';
  const operators = parsePdfTextOperators(content);
  const decodedByStream = [{ index: 0, content, operators }];

  const matches = collectOperatorsInRect({
    decodedByStream,
    pageWidth: 612,
    pageHeight: 792,
    rect: { x: 0.6, y: 0.11, w: 0.1, h: 0.03 },
  });

  assert.equal(matches.length, 0);
});
