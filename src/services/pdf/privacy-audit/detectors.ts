/**
 * Detectors for the pre-send privacy audit. Pure string work: no PDF parsing, no DOM, no worker.
 * Every match carries offsets into the page text; `./span-rects` turns them into rectangles that the
 * whiteout applier can actually redact (pdf-lib removes text only by area, never by offset).
 */

export type PrivacyFindingKind =
  | 'email'
  | 'phone'
  | 'iban'
  | 'card'
  | 'document-id'
  | 'confidential-mark';

export interface PrivacyMatch {
  kind: PrivacyFindingKind;
  /** The matched text exactly as it appears in the page, trimmed at the edges. */
  value: string;
  start: number;
  end: number;
}

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const IBAN_CANDIDATE = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){1,7}(?:[ ]?[A-Z0-9]{1,4})?\b/gi;
const CARD_CANDIDATE = /(?<![\d+])(?:\d[ -]?){12,18}\d(?!\d)/g;
const PHONE_CANDIDATE = /(?<![\w+])(?:\+\d{1,3}[ -]?)?(?:\(\d{1,4}\)[ -]?)?\d(?:[ -]?\d){5,13}(?![\d])/g;
const DATE_LIKE = /^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/;
/** `2024-1127` is a date prefix, not the document number that follows it. */
const DATE_PREFIX = /^(?:19|20)\d{2}[-/.]\d{1,4}$/;

const DOC_KEYWORD =
  /(passport|personal\s+(?:code|id)|personas\s+kods|social\s+security|ssn|document\s+(?:no|number|id)|id\s+(?:no|number)|pers\.?\s*code|личный\s+код|паспорт)/gi;
// A space is not a separator here: "AB1234567 issued" would swallow the next word.
const DOC_TOKEN = /\b[A-Z0-9]{4,12}-?[A-Z0-9]{3,6}\b/gi;
const DOC_WINDOW = 90;

const CONFIDENTIAL_MARK =
  /\b(confidential|strictly\s+private|internal\s+use\s+only|nda|proprietary|do\s+not\s+distribute)\b|(?:строго\s+)?конфиденциально/gi;

const PRIORITY: Record<PrivacyFindingKind, number> = {
  iban: 0,
  card: 1,
  email: 2,
  'document-id': 3,
  phone: 4,
  'confidential-mark': 5,
};

/** IBAN check digits: move the first four characters to the end, map letters to 10..35, mod 97. */
export function isValidIban(candidate: string): boolean {
  const compact = candidate.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) {
    return false;
  }
  const rearranged = `${compact.slice(4)}${compact.slice(0, 4)}`;
  let remainder = 0;
  for (const char of rearranged) {
    const chunk = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
    for (const digit of chunk) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

export function isValidCardNumber(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) {
    return false;
  }
  if (!/^[3456]/.test(digits)) {
    return false;
  }
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let value = Number(digits[index]);
    if (double) {
      value *= 2;
      if (value > 9) {
        value -= 9;
      }
    }
    sum += value;
    double = !double;
  }
  return sum % 10 === 0;
}

/**
 * Document numbers have no checksum, so a bare digit run would redact order numbers and article
 * codes. Only a number that follows an explicit keyword is reported.
 */
function findDocumentIds(text: string): PrivacyMatch[] {
  const matches: PrivacyMatch[] = [];
  DOC_KEYWORD.lastIndex = 0;
  for (let keyword = DOC_KEYWORD.exec(text); keyword; keyword = DOC_KEYWORD.exec(text)) {
    const windowStart = keyword.index + keyword[0].length;
    const windowText = text.slice(windowStart, windowStart + DOC_WINDOW);
    DOC_TOKEN.lastIndex = 0;
    for (let token = DOC_TOKEN.exec(windowText); token; token = DOC_TOKEN.exec(windowText)) {
      const value = token[0].trim();
      if (value.replace(/[^A-Z0-9]/gi, '').length < 7) {
        continue;
      }
      // A keyword can be followed by glued body text: "Administratīvāsatbildībaslikums41.pants"
      // used to pass as a document number. Real document numbers always carry digits; a token with
      // only a stray digit or two is prose.
      if ((value.match(/\d/gu) ?? []).length < 3) {
        continue;
      }
      if (DATE_LIKE.test(value) || DATE_PREFIX.test(value)) {
        continue;
      }
      const start = windowStart + token.index;
      matches.push({ kind: 'document-id', value, start, end: start + token[0].length });
      break;
    }
  }
  return matches;
}

function collect(
  text: string,
  pattern: RegExp,
  kind: PrivacyFindingKind,
  accept?: (value: string) => boolean,
): PrivacyMatch[] {
  const matches: PrivacyMatch[] = [];
  pattern.lastIndex = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const value = match[0].trim();
    if (!value || (accept && !accept(value))) {
      continue;
    }
    const leading = match[0].indexOf(value);
    const start = match.index + Math.max(0, leading);
    matches.push({ kind, value, start, end: start + value.length });
  }
  return matches;
}

function digitCount(value: string): number {
  return (value.match(/\d/g) ?? []).length;
}

/**
 * A phone needs either a country prefix or visible grouping (spaces, dashes, brackets). Bare ten-digit
 * runs are order numbers and invoice references far more often than phone numbers.
 */
function looksLikePhone(value: string): boolean {
  if (DATE_LIKE.test(value.trim())) {
    return false;
  }
  const digits = digitCount(value);
  if (digits < 9 || digits > 15) {
    return false;
  }
  const trimmed = value.trim();
  const hasPrefix = trimmed.startsWith('+');
  const hasParens = /\(\d{2,4}\)/.test(trimmed);
  // Order and invoice references often use the same grouping as a local number. Without a country
  // prefix, only a parenthesised area code or a leading zero separates a phone from a reference.
  const localDialling = /[ ()-]/.test(trimmed) && /^0\d/.test(trimmed);
  return hasPrefix || hasParens || localDialling;
}

/** Drops matches that overlap an already accepted one; narrower kinds win before wider ones. */
/** Drops matches that overlap a higher-priority one: the card number outranks the phone match on
 * its leading zeros, an IBAN outranks a phone read out of its digit groups. */
export function withoutOverlaps(matches: PrivacyMatch[]): PrivacyMatch[] {
  // Priority first: a phone that starts one character earlier must not evict the card number it
  // overlaps ("00 4111 1111 1111 1111" — the leading zeros are not part of the card).
  const sorted = [...matches].sort((left, right) => {
    if (PRIORITY[left.kind] !== PRIORITY[right.kind]) {
      return PRIORITY[left.kind] - PRIORITY[right.kind];
    }
    const lengthDelta = right.end - right.start - (left.end - left.start);
    if (lengthDelta !== 0) {
      return lengthDelta;
    }
    return left.start - right.start;
  });
  const kept: PrivacyMatch[] = [];
  for (const match of sorted) {
    const overlaps = kept.some((other) => match.start < other.end && other.start < match.end);
    if (!overlaps) {
      kept.push(match);
    }
  }
  return kept.sort((left, right) => left.start - right.start);
}

export function detectPrivacyMatches(text: string): PrivacyMatch[] {
  if (!text) {
    return [];
  }
  const matches: PrivacyMatch[] = [
    ...collect(text, EMAIL, 'email'),
    ...collect(text, IBAN_CANDIDATE, 'iban', isValidIban),
    ...collect(text, CARD_CANDIDATE, 'card', isValidCardNumber),
    ...collect(text, PHONE_CANDIDATE, 'phone', looksLikePhone),
    ...findDocumentIds(text),
    ...collect(text, CONFIDENTIAL_MARK, 'confidential-mark'),
  ];
  return withoutOverlaps(matches);
}
