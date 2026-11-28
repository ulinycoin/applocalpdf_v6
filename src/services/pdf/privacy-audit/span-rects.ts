import type { PdfTextLayerSpan } from '../pdf-text-layer-extractor';
import type { PrivacyFindingKind, PrivacyMatch } from './detectors';

/**
 * The audit reads a page as one string; the whiteout applier needs rectangles in the same normalized
 * space the canvas uses. This module is the bridge between the two.
 */

export interface SpanTextIndex {
  text: string;
  spans: readonly PdfTextLayerSpan[];
  /** Offset of every span inside `text`. */
  starts: number[];
}

export interface PrivacyRedactionRect {
  kind: PrivacyFindingKind;
  value: string;
  pageIndex: number;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio: number;
}

const PAD_X_RATIO = 0.004;
const PAD_Y_RATIO = 0.006;

function centerY(span: PdfTextLayerSpan): number {
  return span.yRatio + span.heightRatio / 2;
}

/**
 * Spans arrive in reading order. Concatenating them blindly with a newline would split an email or an
 * IBAN that the extractor handed over in two pieces because of a font change, while joining everything
 * with no separator would glue table columns together. So: same line and close enough means joined,
 * a wide gap means a space, a different line means a newline.
 */
export function buildSpanTextIndex(spans: readonly PdfTextLayerSpan[]): SpanTextIndex {
  let text = '';
  const starts: number[] = [];
  let previous: PdfTextLayerSpan | null = null;
  for (const span of spans) {
    if (previous) {
      const tolerance = Math.max(previous.heightRatio, span.heightRatio) * 0.5;
      const sameLine = Math.abs(centerY(previous) - centerY(span)) <= tolerance;
      if (!sameLine) {
        text += '\n';
      } else {
        const gap = span.xRatio - (previous.xRatio + previous.widthRatio);
        // A space is roughly a quarter of the font size wide. The old flat 0.01 threshold swallowed
        // spaces in 8-11pt body text (a real space is 0.004-0.008 of the page width) and glued words
        // together, which broke keyword-anchored detection on scanned paperwork.
        const spaceThreshold = Math.max(0.0015, previous.fontSizeRatio * 0.2);
        if (gap > spaceThreshold) {
          text += ' ';
        }
      }
    }
    starts.push(text.length);
    text += span.text;
    previous = span;
  }
  return { text, spans, starts };
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Character positions inside a span are turned into horizontal fractions, which assumes the glyphs are
 * spread evenly. That is an approximation, so the rectangle is padded slightly: over-covering a few
 * points is safe for redaction, under-covering a character is not.
 */
export function rectsForMatches(
  index: SpanTextIndex,
  matches: readonly PrivacyMatch[],
  pageIndex: number,
): PrivacyRedactionRect[] {
  const rects: PrivacyRedactionRect[] = [];
  for (const match of matches) {
    for (let spanIndex = 0; spanIndex < index.spans.length; spanIndex += 1) {
      const span = index.spans[spanIndex]!;
      const spanStart = index.starts[spanIndex]!;
      const spanEnd = spanStart + span.text.length;
      if (match.end <= spanStart || match.start >= spanEnd) {
        continue;
      }
      const length = span.text.length;
      if (length === 0) {
        continue;
      }
      const localStart = Math.max(0, match.start - spanStart);
      const localEnd = Math.min(length, match.end - spanStart);
      if (localEnd <= localStart) {
        continue;
      }
      const spanWidth = span.widthRatio;
      const xRatio = clamp01(span.xRatio + (spanWidth * localStart) / length - PAD_X_RATIO);
      const right = clamp01(span.xRatio + (spanWidth * localEnd) / length + PAD_X_RATIO);
      const top = clamp01(span.yRatio - PAD_Y_RATIO);
      const bottom = clamp01(span.yRatio + span.heightRatio + PAD_Y_RATIO);
      rects.push({
        kind: match.kind,
        value: match.value,
        pageIndex,
        xRatio,
        yRatio: top,
        widthRatio: Math.max(0.001, right - xRatio),
        heightRatio: Math.max(0.001, bottom - top),
      });
    }
  }
  return rects;
}
