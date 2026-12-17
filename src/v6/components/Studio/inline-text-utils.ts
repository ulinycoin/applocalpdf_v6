import type { PDFFont } from 'pdf-lib';

export { inferSourceTextStyle } from '../../../../shared/studio-text-edit/infer-source-text-style';

export type FontFamilyId =
  | 'sora'
  | 'times'
  | 'mono'
  | 'roboto'
  | 'noto'
  | 'noto-arabic'
  | 'noto-cjk'
  | 'noto-devanagari';

export interface TextLayerSpanLike {
  id: string;
  text: string;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio: number;
  fontSizeRatio: number;
  fontName?: string;
  fontFamilyHint?: string;
  pageHeightPt?: number;
  ascentRatio?: number;
  transform?: number[];
  sourceFontName?: string;
  sourceFontFamily?: FontFamilyId;
  sourceFontWeight?: 'normal' | 'bold';
  sourceFontStyle?: 'normal' | 'italic';
  color?: string;
}

export interface PointRatio {
  x: number;
  y: number;
}

export interface MergedTextLine {
  left: number;
  top: number;
  width: number;
  height: number;
  text: string;
  fontSizeRatio: number;
  fontName?: string;
  fontFamilyHint?: string;
  pageHeightPt?: number;
  ascentRatio?: number;
  transform?: number[];
  sourceFontName?: string;
  sourceFontFamily?: FontFamilyId;
  sourceFontWeight?: 'normal' | 'bold';
  sourceFontStyle?: 'normal' | 'italic';
  color?: string;
}

const FONT_EXACT_MAP: Record<string, FontFamilyId> = {
  helvetica: 'sora',
  arial: 'sora',
  sans: 'sora',
  freesans: 'sora',
  roboto: 'roboto', // Added
  notosans: 'noto',
  notosansarabic: 'noto-arabic',
  notosanscjk: 'noto-cjk',
  notosansdevanagari: 'noto-devanagari',
  timesroman: 'times',
  timesnewroman: 'times',
  times: 'times',
  serif: 'times',
  courier: 'mono',
  couriernew: 'mono',
  mono: 'mono',
  monospace: 'mono',
};

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Glyph ink bounds as a fraction of the em box, used for covers instead of font-descriptor ascent. */
const TEXT_INK_ASCENT_EM = 0.95;
const TEXT_INK_DESCENT_EM = 0.25;

const clamp01 = (value: number): number => clamp(value, 0, 1);

export function cssFontFamilyFor(fontFamily: FontFamilyId): string {
  if (fontFamily === 'times') return '"Times New Roman", Times, serif';
  if (fontFamily === 'mono') return '"Courier New", Courier, monospace';
  if (fontFamily === 'roboto') return 'Roboto, "Noto Sans", Arial, sans-serif';
  if (fontFamily === 'noto') return '"Noto Sans", Roboto, Arial, sans-serif';
  if (fontFamily === 'noto-arabic') return '"Noto Sans Arabic", "Noto Naskh Arabic", "Noto Sans", serif';
  if (fontFamily === 'noto-cjk') return '"Noto Sans CJK SC", "Noto Sans SC", "Noto Sans JP", "Noto Sans KR", "Noto Sans", sans-serif';
  if (fontFamily === 'noto-devanagari') return '"Noto Sans Devanagari", "Noto Sans", sans-serif';
  return 'Helvetica, Arial, sans-serif';
}

export function getSpanBaselineRatio(span: TextLayerSpanLike): number {
  return clamp01(span.yRatio + (span.ascentRatio ?? span.heightRatio * 0.8));
}

/**
 * Actual glyph ink extent of a string in the preview font, as em fractions. Display headings often
 * have tighter leading than one em (24 pt lines for 29.3 pt text), so a fixed 1.2em cover spills
 * onto the neighbouring line. Canvas metrics follow the real characters; without a DOM the fixed
 * defaults remain the fallback.
 */
export function measureTextInkExtentsEm(
  text: string,
  font: { fontFamily: string; fontWeight: 'normal' | 'bold'; fontStyle: 'normal' | 'italic' },
): { ascentEm: number; descentEm: number } {
  if (typeof document !== 'undefined' && text.trim()) {
    try {
      const ctx = document.createElement('canvas').getContext('2d');
      if (ctx) {
        const sampleSize = 100;
        ctx.font = `${font.fontStyle} ${font.fontWeight} ${sampleSize}px ${font.fontFamily}`;
        const sample = text.replace(/\s+/gu, ' ').trim();
        const metrics = ctx.measureText(sample);
        const ascent = metrics.actualBoundingBoxAscent;
        const descent = metrics.actualBoundingBoxDescent;
        if (
          typeof ascent === 'number' && Number.isFinite(ascent) && ascent > 0
          && typeof descent === 'number' && Number.isFinite(descent) && descent >= 0
        ) {
          return {
            ascentEm: clamp(ascent / sampleSize, 0.4, 1.4),
            descentEm: clamp(descent / sampleSize, 0, 0.8),
          };
        }
      }
    } catch {
      // Fall back to the generic em metrics.
    }
  }
  return { ascentEm: TEXT_INK_ASCENT_EM, descentEm: TEXT_INK_DESCENT_EM };
}

export function textInkVerticalBounds(input: {
  baselineRatio: number;
  fontSizeRatio: number;
  ascentEm?: number;
  descentEm?: number;
}): { top: number; bottom: number } {
  const size = Math.max(0, input.fontSizeRatio);
  const baseline = clamp01(input.baselineRatio);
  const ascentEm = clamp(input.ascentEm ?? TEXT_INK_ASCENT_EM, 0.1, 1.5);
  const descentEm = clamp(input.descentEm ?? TEXT_INK_DESCENT_EM, 0, 1);
  return {
    top: clamp01(baseline - size * ascentEm),
    bottom: clamp01(baseline + size * descentEm),
  };
}

/**
 * Visible ink band of a span. pdf.js reports the font descriptor ascent (often above the line
 * pitch) and descent, so the raw `yRatio..yRatio+heightRatio` box overlaps the lines above and
 * below. Covers and highlight targets must stay inside the glyph ink.
 */
export function spanInkVerticalBounds(span: TextLayerSpanLike): { top: number; height: number } {
  const { top, bottom } = textInkVerticalBounds({
    baselineRatio: getSpanBaselineRatio(span),
    fontSizeRatio: span.fontSizeRatio,
  });
  return { top, height: Math.max(bottom - top, 0.001) };
}

export function normalizeFontName(fontName?: string | null): string {
  if (!fontName) {
    return '';
  }
  const normalized = fontName.trim().replace(/^[A-Z]{6}\+/u, '').toLowerCase();
  return normalized.replace(/[^a-z0-9]+/gu, '');
}

export function resolveFontFamily(fontName?: string, fontFamilyHint?: string): FontFamilyId {
  const candidates = [normalizeFontName(fontName), normalizeFontName(fontFamilyHint)].filter(Boolean);

  for (const candidate of candidates) {
    if (FONT_EXACT_MAP[candidate]) {
      return FONT_EXACT_MAP[candidate];
    }
    if (candidate.includes('roboto')) { // Added
      return 'roboto';
    }
    if (candidate.includes('arabic')) {
      return 'noto-arabic';
    }
    if (
      candidate.includes('cjk')
      || candidate.includes('han')
      || candidate.includes('kana')
      || candidate.includes('hangul')
      || candidate.includes('notosanssc')
      || candidate.includes('notosansjp')
      || candidate.includes('notosanskr')
    ) {
      return 'noto-cjk';
    }
    if (candidate.includes('devanagari') || candidate.includes('hindi')) {
      return 'noto-devanagari';
    }
    if (candidate.includes('noto')) {
      return 'noto';
    }
    if (candidate.includes('courier') || candidate.includes('mono') || candidate.includes('code')) {
      return 'mono';
    }
    if (candidate.includes('times') || (candidate.includes('serif') && !candidate.includes('sans'))) {
      return 'times';
    }
    if (candidate.includes('helvetica') || candidate.includes('arial') || candidate.includes('sans')) {
      return 'sora';
    }
  }

  return 'sora';
}

export function sanitizeInlineText(value: string): string {
  // Remove null characters and other problematic controls, normalize newlines to spaces
  return value.replace(/\0/g, '').replace(/[\r\n]+/gu, ' ');
}

function normalizeTextRun(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

function isOverlappingDuplicateSpan(prev: TextLayerSpanLike, current: TextLayerSpanLike): boolean {
  if (normalizeTextRun(prev.text) !== normalizeTextRun(current.text)) {
    return false;
  }

  const widthTolerance = Math.max(0.0015, Math.min(prev.widthRatio, current.widthRatio) * 0.12);
  const heightTolerance = Math.max(0.0015, Math.min(prev.heightRatio, current.heightRatio) * 0.16);
  const xTolerance = Math.max(0.0015, Math.min(prev.widthRatio, current.widthRatio) * 0.08);
  const yTolerance = Math.max(0.0015, Math.min(prev.heightRatio, current.heightRatio) * 0.18);

  return Math.abs(prev.xRatio - current.xRatio) <= xTolerance
    && Math.abs(prev.yRatio - current.yRatio) <= yTolerance
    && Math.abs(prev.widthRatio - current.widthRatio) <= widthTolerance
    && Math.abs(prev.heightRatio - current.heightRatio) <= heightTolerance
    && Math.abs((prev.xRatio + prev.widthRatio) - (current.xRatio + current.widthRatio)) <= widthTolerance;
}

export function normalizeTextLayerSpans(spans: TextLayerSpanLike[]): TextLayerSpanLike[] {
  if (spans.length < 2) {
    return [...spans];
  }

  const sorted = [...spans].sort((a, b) => (
    a.yRatio - b.yRatio
    || a.xRatio - b.xRatio
    || a.widthRatio - b.widthRatio
    || a.heightRatio - b.heightRatio
    || a.id.localeCompare(b.id)
  ));

  const deduped: TextLayerSpanLike[] = [];
  for (const span of sorted) {
    const last = deduped[deduped.length - 1];
    if (last && isOverlappingDuplicateSpan(last, span)) {
      continue;
    }
    deduped.push(span);
  }
  return deduped;
}

function distanceToRect(point: PointRatio, span: TextLayerSpanLike): number {
  const left = span.xRatio;
  const right = span.xRatio + span.widthRatio;
  const top = span.yRatio;
  const bottom = span.yRatio + span.heightRatio;

  const dx = point.x < left ? left - point.x : point.x > right ? point.x - right : 0;
  const dy = point.y < top ? top - point.y : point.y > bottom ? point.y - bottom : 0;
  return Math.hypot(dx, dy);
}

export function findNearestTextSpan(
  point: PointRatio,
  spans: TextLayerSpanLike[],
  maxDistance = 0.018,
): TextLayerSpanLike | null {
  let best: TextLayerSpanLike | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const span of spans) {
    const distance = distanceToRect(point, span);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = span;
    }
  }

  if (!best || bestDistance > maxDistance) {
    return null;
  }

  return best;
}

export function mergeTextLine(spans: TextLayerSpanLike[], anchor: TextLayerSpanLike): MergedTextLine | null {
  const lineThreshold = Math.max(0.0025, anchor.heightRatio * 0.4);
  const anchorBaseline = anchor.yRatio + (anchor.ascentRatio ?? anchor.heightRatio * 0.8);

  const lineSpans = normalizeTextLayerSpans(spans)
    .filter((candidate) => {
      const candidateBaseline = candidate.yRatio + (candidate.ascentRatio ?? candidate.heightRatio * 0.8);
      // Group by baseline if both have it, otherwise fallback to top/bottom match
      const baselineMatch = Math.abs(candidateBaseline - anchorBaseline) <= lineThreshold;
      const topMatch = Math.abs(candidate.yRatio - anchor.yRatio) <= lineThreshold;
      const bottomMatch = Math.abs((candidate.yRatio + candidate.heightRatio) - (anchor.yRatio + anchor.heightRatio)) <= lineThreshold;

      if (!(baselineMatch || (topMatch && bottomMatch))) {
        return false;
      }

      const xTolerance = Math.max(0.01, anchor.widthRatio * 0.08);
      const sameColumn = Math.abs(candidate.xRatio - anchor.xRatio) <= xTolerance;
      const rowOffset = Math.abs(candidate.yRatio - anchor.yRatio);
      const stackedRows = sameColumn
        && candidate.id !== anchor.id
        && rowOffset > Math.max(0.0025, anchor.heightRatio * 0.25);
      if (stackedRows) {
        const anchorText = anchor.text.replace(/\s+/gu, ' ').trim();
        const candidateText = candidate.text.replace(/\s+/gu, ' ').trim();
        if (
          !anchorText
          || !candidateText
          || candidateText.includes(anchorText)
          || anchorText.includes(candidateText)
          || rowOffset <= Math.max(0.004, anchor.heightRatio * 2.5)
        ) {
          return false;
        }
      }

      return true;
    })
    .sort((a, b) => a.xRatio - b.xRatio);

  if (lineSpans.length === 0) {
    return null;
  }

  // Keep only the contiguous cluster around the clicked anchor span.
  // This avoids accidental horizontal duplication when the same baseline
  // contains old/new text runs after previous saves.
  const anchorIndexById = lineSpans.findIndex((item) => item.id === anchor.id);
  let anchorIndex = anchorIndexById;
  if (anchorIndex < 0) {
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < lineSpans.length; i += 1) {
      const item = lineSpans[i];
      const dx = (item.xRatio + item.widthRatio / 2) - (anchor.xRatio + anchor.widthRatio / 2);
      const dy = (item.yRatio + item.heightRatio / 2) - (anchor.yRatio + anchor.heightRatio / 2);
      const distance = Math.hypot(dx, dy);
      if (distance < bestDistance) {
        bestDistance = distance;
        anchorIndex = i;
      }
    }
  }
  if (anchorIndex < 0) {
    return null;
  }

  // Keep cluster join threshold conservative: duplicated shifted text runs
  // after repeated save cycles often start after a moderate horizontal gap.
  const clusterGapThreshold = Math.max(0.012, anchor.heightRatio * 0.9);
  let start = anchorIndex;
  let end = anchorIndex;

  while (start > 0) {
    const prev = lineSpans[start - 1];
    const curr = lineSpans[start];
    const gap = curr.xRatio - (prev.xRatio + prev.widthRatio);
    if (gap > clusterGapThreshold) {
      break;
    }
    start -= 1;
  }

  while (end < lineSpans.length - 1) {
    const curr = lineSpans[end];
    const next = lineSpans[end + 1];
    const gap = next.xRatio - (curr.xRatio + curr.widthRatio);
    if (gap > clusterGapThreshold) {
      break;
    }
    end += 1;
  }

  const mergedCluster = lineSpans.slice(start, end + 1);

  const left = Math.min(...mergedCluster.map((item) => item.xRatio));
  const top = Math.min(...mergedCluster.map((item) => item.yRatio));
  const right = Math.max(...mergedCluster.map((item) => item.xRatio + item.widthRatio));
  const bottom = Math.max(...mergedCluster.map((item) => item.yRatio + item.heightRatio));

  let mergedText = '';
  let mergedChunkCount = 0;
  const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const firstTokenOf = (value: string): string => {
    const token = value.trim().split(/\s+/u)[0] ?? '';
    return token.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  };
  let firstMergedToken = '';
  for (let i = 0; i < mergedCluster.length; i += 1) {
    const current = mergedCluster[i];
    if (i > 0) {
      const prev = mergedCluster[i - 1];
      const restartGapThreshold = Math.max(0.01, current.heightRatio * 0.55);
      const gap = current.xRatio - (prev.xRatio + prev.widthRatio);
      const currentToken = firstTokenOf(current.text);
      // Some PDFs keep an old line and append a shifted duplicate line after save.
      // If we detect a clear restart of the line after a noticeable gap, stop at first run.
      if (
        firstMergedToken
        && currentToken
        && currentToken === firstMergedToken
        && mergedChunkCount >= 2
        && gap <= restartGapThreshold * 1.25
      ) {
        break;
      }
      if (gap > restartGapThreshold && firstMergedToken && currentToken && currentToken === firstMergedToken) {
        break;
      }
      // Additional protection for repeated shifted runs after multiple edit/save cycles:
      // if the next chunk starts with a token already present in the merged text,
      // treat it as a restarted duplicate line.
      if (gap > restartGapThreshold && currentToken.length >= 3 && mergedText.trim().length >= 8) {
        const tokenRegex = new RegExp(`(^|\\s)${escapeRegex(currentToken)}(\\s|$)`, 'iu');
        if (tokenRegex.test(mergedText.toLowerCase())) {
          break;
        }
      }
    }
    if (i > 0) {
      const prev = mergedCluster[i - 1];
      const gap = current.xRatio - (prev.xRatio + prev.widthRatio);
      // The preview text box includes ascent and descent, so a word gap is much smaller than 15%
      // of the box height. Compare against the glyph em size (fontSizeRatio) instead, or runs on
      // such pages get concatenated ("Guide" + "at" + "support" -> "Guideatsupport").
      const spaceThreshold = Math.max(0.0015, (current.fontSizeRatio ?? current.heightRatio) * 0.15);
      if (gap > spaceThreshold) {
        if (!mergedText.endsWith(' ') && !current.text.startsWith(' ')) {
          mergedText += ' ';
        }
      }
    }
    mergedText += current.text;
    mergedChunkCount += 1;
    if (!firstMergedToken) {
      firstMergedToken = firstTokenOf(mergedText);
    }
  }

  const stripRepeatedSuffix = (value: string): string => {
    const collapseRepeatedRawRuns = (rawValue: string): string => {
      const compact = rawValue.replace(/\s+/gu, '');
      if (compact.length < 8) {
        return rawValue;
      }

      const maxRepeat = Math.floor(compact.length / 2);
      for (let repeatLen = maxRepeat; repeatLen >= 4; repeatLen -= 1) {
        if (compact.length % repeatLen !== 0) {
          continue;
        }
        const prefix = compact.slice(0, repeatLen);
        if (!prefix) {
          continue;
        }

        let repeated = true;
        for (let index = repeatLen; index < compact.length; index += repeatLen) {
          if (compact.slice(index, index + repeatLen) !== prefix) {
            repeated = false;
            break;
          }
        }
        if (!repeated) {
          continue;
        }

        let nonWhitespaceCount = 0;
        for (let index = 0; index < rawValue.length; index += 1) {
          if (!/\s/u.test(rawValue[index] ?? '')) {
            nonWhitespaceCount += 1;
          }
          if (nonWhitespaceCount >= repeatLen) {
            return rawValue.slice(0, index + 1);
          }
        }
      }
      return rawValue;
    };

    const rawCollapsed = collapseRepeatedRawRuns(value);
    if (rawCollapsed !== value) {
      return rawCollapsed;
    }

    const tokens = value.trim().split(/\s+/u).filter(Boolean);
    if (tokens.length < 4) {
      return value;
    }

    const normalizeToken = (token: string): string => token
      .toLowerCase()
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

    const maxRepeat = Math.floor(tokens.length / 2);
    for (let repeatLen = maxRepeat; repeatLen >= 2; repeatLen -= 1) {
      const prefix = tokens.slice(0, repeatLen).map(normalizeToken).join('\u0000');
      const suffix = tokens.slice(tokens.length - repeatLen).map(normalizeToken).join('\u0000');
      if (!prefix || prefix !== suffix) {
        continue;
      }
      return tokens.slice(0, repeatLen).join(' ');
    }
    return value;
  };

  const text = stripRepeatedSuffix(mergedText.replace(/\s+/gu, ' ').trim());
  if (!text) {
    return null;
  }

  const fontSizeRatio = mergedCluster.reduce((acc, current) => Math.max(acc, current.fontSizeRatio), anchor.fontSizeRatio);

  return {
    left,
    top,
    width: right - left,
    height: bottom - top,
    text,
    fontSizeRatio,
    fontName: anchor.fontName,
    fontFamilyHint: anchor.fontFamilyHint,
    pageHeightPt: anchor.pageHeightPt,
    ascentRatio: anchor.ascentRatio,
    transform: anchor.transform,
    sourceFontName: anchor.sourceFontName,
    sourceFontFamily: anchor.sourceFontFamily,
    sourceFontWeight: anchor.sourceFontWeight,
    sourceFontStyle: anchor.sourceFontStyle,
    color: anchor.color,
  };
}

export function estimateInlineFontSizePt(fontSizeRatio: number, pageHeightPt: number): number {
  const size = fontSizeRatio * pageHeightPt;
  // Keep the whole editable range: a tighter clamp made footnotes (6pt) and headlines (120pt)
  // drift from the source size, and that drift looked like an intentional user change on save.
  return Number(clamp(size, 4, 144).toFixed(2));
}

function measureTextWidthWithTracking(font: PDFFont, text: string, fontSize: number, tracking: number): number {
  if (!text) {
    return 0;
  }
  return font.widthOfTextAtSize(text, fontSize) + tracking * Math.max(0, text.length - 1);
}

export interface FittedTextLayout {
  fontSize: number;
  tracking: number;
  overflow: boolean;
}

export function fitTextToWidth(
  font: PDFFont,
  text: string,
  targetWidth: number,
  preferredFontSize: number,
  minFontSize = 8,
): FittedTextLayout {
  const safeText = text || ' ';
  let fontSize = preferredFontSize;
  let tracking = 0;

  const fitAtSize = (size: number) => {
    const baseWidth = font.widthOfTextAtSize(safeText, size);
    // Add a small 2% tolerance to targetWidth to prevent aggressive compression
    // when the browser's rendered width slightly exceeds the PDF-computed width.
    const effectiveTargetWidth = targetWidth * 1.02;

    if (baseWidth <= effectiveTargetWidth || safeText.length <= 1) {
      return { size, tracking: 0, width: baseWidth };
    }
    const minTracking = -0.05 * size; // Less aggressive negative tracking limit
    const neededTracking = (effectiveTargetWidth - baseWidth) / (safeText.length - 1);
    const nextTracking = clamp(neededTracking, minTracking, 0);
    const width = measureTextWidthWithTracking(font, safeText, size, nextTracking);
    return { size, tracking: nextTracking, width };
  };

  let fitted = fitAtSize(fontSize);
  // Compare against effective target width for overflow loop too
  const effectiveTargetWidth = targetWidth * 1.02;
  while (fitted.width > effectiveTargetWidth && fontSize > minFontSize) {
    fontSize = Math.max(minFontSize, fontSize - 0.5);
    fitted = fitAtSize(fontSize);
  }

  tracking = fitted.tracking;

  return {
    fontSize,
    tracking,
    overflow: fitted.width > targetWidth,
  };
}

export interface CssTextFont {
  fontSizePx: number;
  lineHeight: number;
  fontFamily: string;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
}

export interface PdfTextBaseline {
  /** Ascent in PDF points, as seeded from the source text span. */
  ascent?: number;
  /** Ascent as a fraction of the page height. */
  ascentRatio?: number;
  /** Alphabetic baseline as a fraction of the page height. */
  baselineRatio?: number;
  /** Element top as a fraction of the page height. */
  elementTopRatio?: number;
  /** Font size in preview CSS pixels. */
  fontSizePx: number;
  lineHeight: number;
  /** Brand-new text overlay (not a replacement of existing PDF glyphs). */
  isOverlayText: boolean;
  previewPxPerPt: number;
  pageHeightPx: number;
}

function readCanvasFontMetrics(input: CssTextFont): { ascent: number; descent: number } {
  const fontSizePx = Math.max(1, Number.isFinite(input.fontSizePx) ? input.fontSizePx : 1);
  let ascent = fontSizePx * 0.8;
  let descent = fontSizePx * 0.2;
  if (typeof document === 'undefined') {
    return { ascent, descent };
  }
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) {
      return { ascent, descent };
    }
    ctx.font = `${input.fontStyle} ${input.fontWeight} ${fontSizePx}px ${input.fontFamily}`;
    const metrics = ctx.measureText('Mg');
    const boxAscent = (metrics as TextMetrics & { fontBoundingBoxAscent?: number }).fontBoundingBoxAscent;
    const boxDescent = (metrics as TextMetrics & { fontBoundingBoxDescent?: number }).fontBoundingBoxDescent;
    if (
      typeof boxAscent === 'number' && Number.isFinite(boxAscent) && boxAscent > 0
      && typeof boxDescent === 'number' && Number.isFinite(boxDescent) && boxDescent >= 0
    ) {
      ascent = boxAscent;
      descent = boxDescent;
    }
  } catch {
    // Fall back to the generic em metrics; drawing still works.
  }
  return { ascent, descent };
}

/** Distance from the top of the CSS line box to the alphabetic baseline. */
export function measureCssBaselineOffset(input: CssTextFont): number {
  const fontSizePx = Math.max(1, Number.isFinite(input.fontSizePx) ? input.fontSizePx : 1);
  const lineHeight = Number.isFinite(input.lineHeight) && input.lineHeight > 0 ? Math.max(1, input.lineHeight) : 1.2;
  const lineBox = fontSizePx * lineHeight;
  const { ascent, descent } = readCanvasFontMetrics(input);
  return (lineBox - (ascent + descent)) / 2 + ascent;
}

/**
 * Distance from the element top to the PDF text baseline in preview pixels, mirroring the export
 * applier: `baselineRatio` wins, then the seeded ascent, then the overlay em fallback.
 */
export function previewTextBaselineOffset(input: PdfTextBaseline): number {
  if (typeof input.baselineRatio === 'number' && Number.isFinite(input.baselineRatio)) {
    const top = typeof input.elementTopRatio === 'number' && Number.isFinite(input.elementTopRatio)
      ? clamp(input.elementTopRatio, 0, 1)
      : 0;
    return (clamp(input.baselineRatio, 0, 1) - top) * input.pageHeightPx;
  }
  let ascentPx: number;
  if (typeof input.ascentRatio === 'number' && Number.isFinite(input.ascentRatio)) {
    ascentPx = input.ascentRatio * input.pageHeightPx;
  } else if (typeof input.ascent === 'number' && Number.isFinite(input.ascent)) {
    ascentPx = input.ascent * input.previewPxPerPt;
  } else {
    ascentPx = input.fontSizePx * 0.8;
  }
  const lineBox = input.fontSizePx * Math.max(1, input.lineHeight);
  const halfLeading = input.isOverlayText ? Math.max(0, (lineBox - input.fontSizePx) / 2) : 0;
  return ascentPx + halfLeading;
}

/** Vertical shift that puts the CSS baseline on the PDF baseline. */
export function previewTextVerticalShift(input: PdfTextBaseline & CssTextFont): number {
  const shift = previewTextBaselineOffset(input) - measureCssBaselineOffset(input);
  return Number.isFinite(shift) ? shift : 0;
}

/** Width of the widest line in CSS pixels (canvas metrics, 0 when unavailable). */
export function measurePreviewTextWidth(
  text: string,
  fontSizePx: number,
  font: Pick<CssTextFont, 'fontFamily' | 'fontWeight' | 'fontStyle'>,
  letterSpacingPx: number,
): number {
  if (typeof document === 'undefined') {
    return 0;
  }
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) {
      return 0;
    }
    ctx.font = `${font.fontStyle} ${font.fontWeight} ${fontSizePx}px ${font.fontFamily}`;
    const lines = (text || ' ').split('\n');
    let maxWidth = 0;
    for (const line of lines) {
      const value = line || ' ';
      const width = ctx.measureText(value).width + Math.max(0, value.length - 1) * letterSpacingPx;
      maxWidth = Math.max(maxWidth, width);
    }
    return maxWidth;
  } catch {
    return 0;
  }
}
