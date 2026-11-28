import assert from 'node:assert/strict';
import test from 'node:test';
import type { PdfTextLayerSpan } from '../pdf-text-layer-extractor';
import { detectPrivacyMatches, isValidCardNumber, isValidIban, withoutOverlaps } from './detectors';
import { buildSpanTextIndex, rectsForMatches } from './span-rects';

test('isValidIban accepts real checksums and rejects a changed last digit', () => {
  assert.equal(isValidIban('LV80BANK0000435195001'), true);
  assert.equal(isValidIban('DE89 3704 0044 0532 0130 00'), true);
  assert.equal(isValidIban('LV80BANK0000435195002'), false);
  assert.equal(isValidIban('not an iban'), false);
});

test('isValidCardNumber uses the Luhn check and refuses unknown prefixes', () => {
  assert.equal(isValidCardNumber('4111 1111 1111 1111'), true);
  assert.equal(isValidCardNumber('4111111111111112'), false);
  assert.equal(isValidCardNumber('1111111111111111'), false);
});

test('detectPrivacyMatches reports an email, a phone and a confidential mark', () => {
  const text = 'Write to a.b@example.com or call +371 2912 3456. CONFIDENTIAL';
  const matches = detectPrivacyMatches(text);

  assert.deepEqual(
    matches.map((match) => [match.kind, match.value]),
    [
      ['email', 'a.b@example.com'],
      ['phone', '+371 2912 3456'],
      ['confidential-mark', 'CONFIDENTIAL'],
    ],
  );
});

test('a phone without a prefix or grouping is not treated as a phone', () => {
  const matches = detectPrivacyMatches('Invoice 20241127 total 123456789012');
  assert.deepEqual(matches, []);
});

test('an IBAN typed with spaces is matched once and not doubled as a phone', () => {
  const matches = detectPrivacyMatches('Account LV80 BANK 0000 4351 9500 1 end');

  assert.equal(matches.length, 1);
  assert.equal(matches[0]?.kind, 'iban');
  assert.equal(matches[0]?.value, 'LV80 BANK 0000 4351 9500 1');
});

test('a card number with spaces is matched as a card, not as a phone or document id', () => {
  const matches = detectPrivacyMatches('Card 4111 1111 1111 1111 expires later');

  assert.deepEqual(
    matches.map((match) => match.kind),
    ['card'],
  );
});

test('document numbers are reported only next to an explicit keyword', () => {
  assert.deepEqual(detectPrivacyMatches('Order 123456-7890 shipped'), []);
  assert.deepEqual(detectPrivacyMatches('Renewal 123456-7890 shipped'), []);

  const anchored = detectPrivacyMatches('Passport AB1234567 issued in Riga');
  assert.deepEqual(
    anchored.map((match) => [match.kind, match.value]),
    [['document-id', 'AB1234567']],
  );
});

test('Russian confidential wording is recognised', () => {
  const matches = detectPrivacyMatches('Строго конфиденциально: только для внутреннего использования');
  assert.equal(matches[0]?.kind, 'confidential-mark');
});

function span(text: string, x: number, y: number, width: number, height = 0.02): PdfTextLayerSpan {
  return { id: text, text, xRatio: x, yRatio: y, widthRatio: width, heightRatio: height, fontSizeRatio: height };
}

test('rectsForMatches maps offsets inside one span proportionally', () => {
  const spans = [span('mail: a.b@example.com', 0.1, 0.2, 0.4)];
  const index = buildSpanTextIndex(spans);
  const matches = detectPrivacyMatches(index.text);

  const rects = rectsForMatches(index, matches, 3);

  assert.equal(rects.length, 1);
  const rect = rects[0]!;
  assert.equal(rect.pageIndex, 3);
  assert.equal(rect.kind, 'email');
  const startFraction = 'mail: '.length / spans[0]!.text.length;
  assert.ok(Math.abs(rect.xRatio - (0.1 + 0.4 * startFraction) + 0.004) < 1e-6);
  assert.ok(rect.widthRatio > 0 && rect.xRatio + rect.widthRatio <= 1);
});

test('a cover stays inside the text line and does not reach the line above', () => {
  const spans = [span('personas kods 13067410411', 0.14, 0.5, 0.3, 0.0131)];
  const index = buildSpanTextIndex(spans);
  const rects = rectsForMatches(index, detectPrivacyMatches(index.text), 1);

  assert.equal(rects.length, 1);
  const rect = rects[0]!;
  assert.ok(rect.yRatio >= 0.5 - 0.0015, `cover starts at ${rect.yRatio}, above the span top`);
  assert.ok(rect.heightRatio <= 0.0131 + 0.0025, `cover is ${rect.heightRatio} tall for a 0.0131 line`);
});

test('rectsForMatches splits a match that crosses two spans on the same line', () => {
  const spans = [span('contact a.b@example', 0.05, 0.1, 0.3), span('.com now', 0.35, 0.1, 0.1)];
  const index = buildSpanTextIndex(spans);
  const matches = detectPrivacyMatches(index.text);

  assert.equal(matches.length, 1);
  assert.equal(matches[0]?.value, 'a.b@example.com');
  const rects = rectsForMatches(index, matches, 0);

  assert.equal(rects.length, 2);
  assert.ok(rects[0]!.widthRatio > 0);
  assert.ok(rects[1]!.xRatio >= 0.3);
});

test('a span break on a new line does not glue half an address to the next line', () => {
  const spans = [span('contact a.b@example', 0.05, 0.1, 0.3), span('.com now', 0.05, 0.2, 0.1)];
  const index = buildSpanTextIndex(spans);

  assert.equal(detectPrivacyMatches(index.text).length, 0);
});

test('a body-text space between word spans becomes a space, not a glue', () => {
  const spans = [span('personas', 0.14, 0.5, 0.05, 0.0131), span('kods', 0.198, 0.5, 0.03, 0.0131)];
  const index = buildSpanTextIndex(spans);

  assert.equal(index.text, 'personas kods');
  assert.deepEqual(
    detectPrivacyMatches(index.text).map((match) => [match.kind, match.value]),
    [],
  );
});

test('glued prose after a keyword is not reported as a document number', () => {
  const matches = detectPrivacyMatches('personas kods\nAdministratīvāsatbildībaslikums41.pants.');

  assert.deepEqual(matches.filter((match) => match.kind === 'document-id'), []);
});

test('spans far apart on one line are separated by a space, not glued together', () => {
  const index = buildSpanTextIndex([span('left', 0.05, 0.1, 0.05), span('right', 0.8, 0.1, 0.05)]);
  assert.equal(index.text, 'left right');
});

test('rectsForMatches returns nothing when the text has no findings', () => {
  const index = buildSpanTextIndex([span('plain invoice text', 0, 0, 1)]);
  assert.deepEqual(rectsForMatches(index, detectPrivacyMatches(index.text), 0), []);
});

test('a phone that starts inside a card number never evicts the card', () => {
  const matches = withoutOverlaps([
    { kind: 'phone', value: '00 4111 1111 1111 1111', start: 0, end: 22 },
    { kind: 'card', value: '4111 1111 1111 1111', start: 3, end: 22 },
  ]);

  assert.deepEqual(
    matches.map((match) => match.kind),
    ['card'],
  );
});

test('a date prefix after the keyword is not reported as the document number', () => {
  const matches = detectPrivacyMatches('Passport 2024-1127 AB1234567');

  assert.deepEqual(
    matches.map((match) => [match.kind, match.value]),
    [['document-id', 'AB1234567']],
  );
});

test('a phone with a parenthesised area code keeps a short subscriber number', () => {
  const matches = detectPrivacyMatches('Call +49 (30) 123456 now');

  assert.deepEqual(
    matches.map((match) => [match.kind, match.value]),
    [['phone', '+49 (30) 123456']],
  );
});
