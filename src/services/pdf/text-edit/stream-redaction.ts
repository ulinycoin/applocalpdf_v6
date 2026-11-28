import type { PdfParsedTextOperator } from '../pdf-content-stream-parser';
import { parsePdfTextOperators } from '../pdf-content-stream-parser';
import { segmentGlyphCodes, type PdfFontWidths } from './font-widths';
import type { NormalizedOriginalRect } from './original-rect';

export interface DecodedPdfStreamSlice {
  index: number;
  content: string;
  operators: PdfParsedTextOperator[];
}

export interface StreamOperatorRef {
  streamIndex: number;
  operator: PdfParsedTextOperator;
}

export function removeOperatorsFromContent(content: string, operators: PdfParsedTextOperator[]): string {
  const sorted = [...operators].sort((left, right) => right.start - left.start);
  let next = content;
  for (const operator of sorted) {
    if (operator.start < 0 || operator.end > next.length || operator.start >= operator.end) {
      continue;
    }
    next = `${next.slice(0, operator.start)}${next.slice(operator.end)}`;
  }
  return next;
}

function lookupFontWidths(
  map: Map<string, PdfFontWidths> | undefined,
  resourceName: string | undefined,
): PdfFontWidths | undefined {
  if (!map || !resourceName) {
    return undefined;
  }
  // The parser keeps the PDF name form (/FNT0); page resources are keyed without it.
  return map.get(resourceName.replace(/^\//u, ''));
}

/** Full-width scripts advance roughly one em; Latin and Cyrillic about half an em. */
const FULL_WIDTH_CHAR = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60\uffe0-\uffe6]/u;

/**
 * Horizontal advance of one text operator, estimated from its decoded text and font size. The
 * outline widths live in the embedded font and are not parsed here, so the estimate is coarse on
 * purpose: it only decides whether the operator overlaps a redaction rect.
 */
export function estimateOperatorWidthPt(
  operator: PdfParsedTextOperator,
  fontWidths?: PdfFontWidths,
): number {
  const fontSize = operator.fontSize;
  if (!Number.isFinite(fontSize) || !fontSize || fontSize <= 0) {
    return 0;
  }
  if (fontWidths) {
    // Identity-H operators carry two bytes per glyph; counting each byte as a character doubles the
    // width and makes a word reach into a rect it never touches.
    let thousandths = 0;
    for (const segment of operator.textSegments) {
      for (const code of segmentGlyphCodes(segment, fontWidths.twoByte)) {
        thousandths += fontWidths.widths.get(code) ?? fontWidths.defaultWidth;
      }
    }
    return (thousandths / 1000) * fontSize;
  }
  let em = 0;
  for (const segment of operator.textSegments) {
    for (const char of segment) {
      em += FULL_WIDTH_CHAR.test(char) ? 1 : 0.5;
    }
  }
  return em * fontSize;
}

export function operatorIntersectsRect(params: {
  operator: PdfParsedTextOperator;
  pageWidth: number;
  pageHeight: number;
  rect: NormalizedOriginalRect;
  paddingRatio?: number;
  /** Vertical slack is tighter than horizontal: a line above a tight rect is 2–3 pt away. */
  paddingYRatio?: number;
  fontWidths?: PdfFontWidths;
}): boolean {
  const {
    operator,
    pageWidth,
    pageHeight,
    rect,
    paddingRatio = 0.004,
    paddingYRatio = 0.0015,
    fontWidths,
  } = params;
  if (!Number.isFinite(operator.textMatrixX) || !Number.isFinite(operator.textMatrixY)) {
    return false;
  }

  const padX = paddingRatio * pageWidth;
  const padY = paddingYRatio * pageHeight;
  const left = rect.x * pageWidth - padX;
  const right = (rect.x + rect.w) * pageWidth + padX;
  const pdfTop = pageHeight - rect.y * pageHeight + padY;
  const pdfBottom = pageHeight - (rect.y + rect.h) * pageHeight - padY;
  const opX = operator.textMatrixX as number;
  const opY = operator.textMatrixY as number;
  // A whole line is often one Tj: compare the operator's extent, not just where it starts, or the
  // rect paints over text that stays in the stream.
  const opRight = opX + estimateOperatorWidthPt(operator, fontWidths);

  return opRight >= left && opX <= right && opY >= pdfBottom && opY <= pdfTop;
}

export function collectOperatorsInRect(params: {
  decodedByStream: DecodedPdfStreamSlice[];
  pageWidth: number;
  pageHeight: number;
  rect: NormalizedOriginalRect;
  fontWidthsByResource?: Map<string, PdfFontWidths>;
}): StreamOperatorRef[] {
  const matches: StreamOperatorRef[] = [];
  for (const entry of params.decodedByStream) {
    for (const operator of entry.operators) {
      const fontWidths = lookupFontWidths(params.fontWidthsByResource, operator.fontResourceName);
      if (operatorIntersectsRect({
        operator,
        pageWidth: params.pageWidth,
        pageHeight: params.pageHeight,
        rect: params.rect,
        fontWidths,
      })) {
        matches.push({ streamIndex: entry.index, operator });
      }
    }
  }
  return matches;
}

export function collectOperatorsForRedaction(params: {
  decodedByStream: DecodedPdfStreamSlice[];
  pageWidth: number;
  pageHeight: number;
  rect: NormalizedOriginalRect;
  anchorOperator?: PdfParsedTextOperator;
  fontSizeRatio?: number;
  fontWidthsByResource?: Map<string, PdfFontWidths>;
}): StreamOperatorRef[] {
  const anchor = resolveRedactionAnchorOperator(params);
  if (!anchor) {
    return [];
  }

  const anchorY = anchor.textMatrixY as number;
  const fontSizePt = Math.max(
    8,
    anchor.fontSize ?? (params.fontSizeRatio ?? params.rect.h * 0.85) * params.pageHeight,
  );
  const lineThreshold = Math.max(2, fontSizePt * 0.45);
  const padX = params.pageWidth * 0.004;
  const left = params.rect.x * params.pageWidth - padX;
  const right = (params.rect.x + params.rect.w) * params.pageWidth + padX;

  const matches: StreamOperatorRef[] = [];
  for (const entry of params.decodedByStream) {
    for (const operator of entry.operators) {
      if (!Number.isFinite(operator.textMatrixX) || !Number.isFinite(operator.textMatrixY)) {
        continue;
      }
      const opX = operator.textMatrixX as number;
      const opY = operator.textMatrixY as number;
      const fontWidths = lookupFontWidths(params.fontWidthsByResource, operator.fontResourceName);
      if (opX > right || opX + estimateOperatorWidthPt(operator, fontWidths) < left) {
        continue;
      }
      if (Math.abs(opY - anchorY) > lineThreshold) {
        continue;
      }
      matches.push({ streamIndex: entry.index, operator });
    }
  }
  return matches;
}

function resolveRedactionAnchorOperator(params: {
  decodedByStream: DecodedPdfStreamSlice[];
  pageWidth: number;
  pageHeight: number;
  rect: NormalizedOriginalRect;
  anchorOperator?: PdfParsedTextOperator;
}): PdfParsedTextOperator | undefined {
  if (Number.isFinite(params.anchorOperator?.textMatrixY)) {
    return params.anchorOperator;
  }

  const top = params.pageHeight - params.rect.y * params.pageHeight;
  const bottom = params.pageHeight - (params.rect.y + params.rect.h) * params.pageHeight;
  const targetX = (params.rect.x + params.rect.w / 2) * params.pageWidth;
  let best: PdfParsedTextOperator | undefined;
  let bestDx = Number.POSITIVE_INFINITY;

  // Only baselines inside the box belong to the box. Picking the globally nearest line instead pulls
  // in the line above when a tight rect ends a fraction of a point below it, and the whole neighbor
  // line is then removed ("automobili, valsts" next to a redacted document number).
  for (const entry of params.decodedByStream) {
    for (const operator of entry.operators) {
      if (!Number.isFinite(operator.textMatrixX) || !Number.isFinite(operator.textMatrixY)) {
        continue;
      }
      const opY = operator.textMatrixY as number;
      if (opY < bottom || opY > top) {
        continue;
      }
      const dx = Math.abs((operator.textMatrixX as number) - targetX);
      if (dx < bestDx) {
        bestDx = dx;
        best = operator;
      }
    }
  }
  return best;
}

export function sameStreamOperator(left: StreamOperatorRef, right: StreamOperatorRef): boolean {
  return left.streamIndex === right.streamIndex
    && left.operator.start === right.operator.start
    && left.operator.end === right.operator.end;
}

export function matchesPatchedOperator(candidate: StreamOperatorRef, patched?: StreamOperatorRef): boolean {
  if (!patched) {
    return false;
  }
  if (candidate.streamIndex !== patched.streamIndex) {
    return false;
  }

  const candidateX = candidate.operator.textMatrixX;
  const candidateY = candidate.operator.textMatrixY;
  const patchedX = patched.operator.textMatrixX;
  const patchedY = patched.operator.textMatrixY;
  if (
    Number.isFinite(candidateX)
    && Number.isFinite(candidateY)
    && Number.isFinite(patchedX)
    && Number.isFinite(patchedY)
  ) {
    return Math.abs((candidateX as number) - (patchedX as number)) <= 0.5
      && Math.abs((candidateY as number) - (patchedY as number)) <= 0.5;
  }

  return sameStreamOperator(candidate, patched);
}

export function redactOperatorsInDecodedStreams(
  decodedByStream: DecodedPdfStreamSlice[],
  operatorsToRemove: StreamOperatorRef[],
): void {
  const grouped = new Map<number, PdfParsedTextOperator[]>();
  for (const item of operatorsToRemove) {
    const list = grouped.get(item.streamIndex) ?? [];
    list.push(item.operator);
    grouped.set(item.streamIndex, list);
  }

  for (const entry of decodedByStream) {
    const toRemove = grouped.get(entry.index);
    if (!toRemove || toRemove.length === 0) {
      continue;
    }
    entry.content = removeOperatorsFromContent(entry.content, toRemove);
    entry.operators = parsePdfTextOperators(entry.content);
  }
}
