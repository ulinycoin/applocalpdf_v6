import type { WorkerEmbeddedPreviewFont, WorkerStudioFontFamilyId } from '../../core/types/contracts';
import { inferTypographyFromBaseFont } from './text-edit/source-font';
interface PdfJsLike {
  getDocument(params: { data: Uint8Array; disableWorker: boolean; verbosity?: number; fontExtraProperties?: boolean }): { promise: Promise<any> };
  GlobalWorkerOptions?: { workerSrc?: string };
  VerbosityLevel?: { ERRORS?: number };
  OPS?: { setFont?: number };
}

export interface PdfTextLayerSpan {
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
  descentRatio?: number;
  transform?: number[];
  sourceFontName?: string;
  sourceFontFamily?: WorkerStudioFontFamilyId;
  sourceFontWeight?: 'normal' | 'bold';
  sourceFontStyle?: 'normal' | 'italic';
  color?: string;
}

export interface PdfTextLayerResult {
  spans: PdfTextLayerSpan[];
  pageCount: number;
  width: number;
  height: number;
  fonts?: WorkerEmbeddedPreviewFont[];
}

let pdfJsPromise: Promise<PdfJsLike | null> | null = null;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function readFontSizePt(transform: number[]): number {
  if (!Array.isArray(transform) || transform.length < 4) {
    return 8;
  }
  return Math.hypot(transform[2] ?? 0, transform[3] ?? 0)
    || Math.hypot(transform[0] ?? 0, transform[1] ?? 0)
    || 8;
}

function multiplyTransform(m1: number[], m2: number[]): number[] {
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

async function loadPdfJs(): Promise<PdfJsLike | null> {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      const loaders: Array<() => Promise<unknown>> = [
        () => import('pdfjs-dist/legacy/build/pdf.mjs'),
        () => import('pdfjs-dist/build/pdf.mjs'),
        () => import('pdfjs-dist'),
      ];
      for (const load of loaders) {
        try {
          const mod = (await load()) as PdfJsLike;
          if (mod && typeof mod.getDocument === 'function') {
            if (mod.GlobalWorkerOptions && !mod.GlobalWorkerOptions.workerSrc) {
              const workerLoaders: Array<() => Promise<{ default?: string }>> = [
                () => import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
                () => import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
              ];
              for (const loadWorkerSrc of workerLoaders) {
                try {
                  const workerSrcMod = await loadWorkerSrc();
                  if (workerSrcMod.default) {
                    mod.GlobalWorkerOptions.workerSrc = workerSrcMod.default;
                    break;
                  }
                } catch {
                  // Try next worker bundle candidate.
                }
              }
            }
            return mod;
          }
        } catch {
          // Try next candidate.
        }
      }
      return null;
    })();
  }
  return pdfJsPromise;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Loads the font programs pdf.js decodes while building the operator list, so the editor can draw
 * the clicked line with the embedded face instead of a fallback family. Type3 and standard fonts
 * without embedded data are skipped.
 */
async function extractEmbeddedPreviewFonts(pdfjs: PdfJsLike, page: any): Promise<WorkerEmbeddedPreviewFont[]> {
  const setFont = pdfjs.OPS?.setFont;
  if (typeof setFont !== 'number') {
    return [];
  }
  let operatorList: { fnArray: number[]; argsArray: any[] };
  try {
    operatorList = await page.getOperatorList();
  } catch {
    return [];
  }
  const fonts = new Map<string, WorkerEmbeddedPreviewFont>();
  const visited = new Set<string>();
  for (let i = 0; i < operatorList.fnArray.length; i += 1) {
    if (operatorList.fnArray[i] !== setFont) {
      continue;
    }
    const loadedName = String(operatorList.argsArray[i]?.[0] ?? '');
    if (!loadedName || visited.has(loadedName)) {
      continue;
    }
    visited.add(loadedName);
    let font: any;
    try {
      font = page.commonObjs.get(loadedName);
    } catch {
      continue;
    }
    const data = font?.data;
    if (!data || typeof data.length !== 'number' || data.length === 0) {
      continue;
    }
    const name = String(font.name || loadedName).replace(/^[A-Z]{6}\+/, '');
    if (!name || fonts.has(name)) {
      continue;
    }
    const typography = inferTypographyFromBaseFont(name);
    fonts.set(name, {
      name,
      mimetype: typeof font.mimetype === 'string' && font.mimetype ? font.mimetype : 'font/opentype',
      dataBase64: bytesToBase64(new Uint8Array(data)),
      fontWeight: typography?.fontWeight ?? 'normal',
      fontStyle: typography?.fontStyle ?? 'normal',
    });
  }
  return Array.from(fonts.values());
}

export async function extractPdfTextLayerSpans(
  pdfBytes: Uint8Array,
  pageNumber: number,
  scale = 2.0,
): Promise<PdfTextLayerSpan[]> {
  const pdfjs = await loadPdfJs();
  if (!pdfjs) {
    return [];
  }

  const safeBytes = new Uint8Array(pdfBytes);
  const loadingTask = pdfjs.getDocument({
    data: safeBytes,
    disableWorker: true,
    verbosity: pdfjs.VerbosityLevel?.ERRORS ?? 0,
  });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(pageNumber);
  const pageViewport = page.getViewport({ scale: 1.0 });
  const viewport = page.getViewport({ scale });
  const textContent = await page.getTextContent();
  const textStyles = textContent.styles as Record<string, { ascent?: number; descent?: number; fontFamily?: string }>;

  const spans: PdfTextLayerSpan[] = [];
  for (let i = 0; i < textContent.items.length; i += 1) {
    const item = textContent.items[i] as any;
    if (!item || typeof item.str !== 'string' || item.str.trim().length === 0 || !Array.isArray(item.transform)) {
      continue;
    }

    const tx = multiplyTransform(viewport.transform as number[], item.transform as number[]);
    const x = tx[4];
    const y = tx[5];
    const fontSizePt = readFontSizePt(item.transform as number[]);
    const fontHeight = Math.hypot(tx[2], tx[3]) || (Number(item.height) * scale) || fontSizePt * scale;
    const style = textStyles[item.fontName];
    let fontAscent = fontHeight;
    if (style?.ascent) {
      fontAscent = style.ascent * fontHeight;
    } else if (style?.descent) {
      fontAscent = (1 + style.descent) * fontHeight;
    }

    let fontDescent = fontHeight * 0.18;
    if (style?.descent) {
      fontDescent = Math.abs(style.descent) * fontHeight;
    }

    const estimatedWidth = fontHeight * item.str.length * 0.46;
    const width = Math.max(1, (Number(item.width) * scale || estimatedWidth));
    const height = Math.max(1, (Number(item.height) * scale || fontHeight * 1.1));
    const top = y - fontAscent;

    spans.push({
      id: `span-${i}-${item.str.length}`,
      text: item.str,
      xRatio: clamp01(x / viewport.width),
      yRatio: clamp01(top / viewport.height),
      widthRatio: clamp(width / viewport.width, 0.001, 1),
      heightRatio: clamp(height / viewport.height, 0.001, 1),
      fontSizeRatio: clamp(fontSizePt / pageViewport.height, 0.004, 0.25),
      fontName: item.fontName,
      fontFamilyHint: style?.fontFamily,
      pageHeightPt: pageViewport.height,
      ascentRatio: clamp01(fontAscent / viewport.height),
      descentRatio: clamp01(fontDescent / viewport.height),
      transform: item.transform as number[],
    });
  }

  return spans;
}

export async function extractTextLayerForPreview(
  pdfBytes: Uint8Array,
  pageNumber: number,
  scale = 2.0,
): Promise<PdfTextLayerResult> {
  const pdfjs = await loadPdfJs();
  if (!pdfjs) {
    return { spans: [], pageCount: 1, width: 595, height: 842 };
  }

  const safeBytes = new Uint8Array(pdfBytes);
  const loadingTask = pdfjs.getDocument({
    data: safeBytes,
    disableWorker: true,
    verbosity: pdfjs.VerbosityLevel?.ERRORS ?? 0,
    // pdf.js releases the decoded font programs unless asked to keep them; the preview needs them
    // to register the real face for the editing overlay.
    fontExtraProperties: true,
  });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(pageNumber);
  const pageViewport = page.getViewport({ scale: 1.0 });
  const viewport = page.getViewport({ scale });
  const textContent = await page.getTextContent();
  const textStyles = textContent.styles as Record<string, { ascent?: number; descent?: number; fontFamily?: string }>;
  const fonts = await extractEmbeddedPreviewFonts(pdfjs, page);

  const spans: PdfTextLayerSpan[] = [];
  for (let i = 0; i < textContent.items.length; i += 1) {
    const item = textContent.items[i] as any;
    if (!item || typeof item.str !== 'string' || item.str.trim().length === 0 || !Array.isArray(item.transform)) {
      continue;
    }

    const viewportTransform = viewport.transform as number[];
    const textMatrix = item.transform as number[];
    const tx = multiplyTransform(viewportTransform, textMatrix);
    const x = tx[4];
    const y = tx[5];
    const fontSizePt = readFontSizePt(textMatrix);
    const fontHeight = Math.hypot(tx[2], tx[3]) || (Number(item.height) * scale) || fontSizePt * scale;
    const style = textStyles[item.fontName];
    let fontAscent = fontHeight;
    if (style?.ascent) {
      fontAscent = style.ascent * fontHeight;
    } else if (style?.descent) {
      fontAscent = (1 + style.descent) * fontHeight;
    }

    let fontDescent = fontHeight * 0.18;
    if (style?.descent) {
      fontDescent = Math.abs(style.descent) * fontHeight;
    }

    // A text run is a box in the text's own coordinate system, and `/Rotate` turns it on screen, so
    // the displayed box has to be built from the mapped corners. Assuming a horizontal run put the
    // width along the wrong axis on every rotated page — the editor then framed (and edited) a band
    // perpendicular to the text.
    const [ua, ub, uc, ud, ue, uf] = textMatrix;
    const baselineLength = Math.hypot(ua, ub) || fontSizePt || 1;
    const upLength = Math.hypot(uc, ud) || 1;
    const emUnits = baselineLength;
    const ascentLength = fontHeight > 0 ? (fontAscent / fontHeight) * emUnits : emUnits;
    const descentLength = fontHeight > 0 ? (fontDescent / fontHeight) * emUnits : emUnits * 0.18;
    const runWidth = Math.max(1, Number(item.width) || (fontHeight * item.str.length * 0.46));
    const baselineUnit = { x: ua / baselineLength, y: ub / baselineLength };
    const upUnit = { x: uc / upLength, y: ud / upLength };
    const toDisplay = (px: number, py: number) => ({
      x: (viewportTransform[0] * px) + (viewportTransform[2] * py) + viewportTransform[4],
      y: (viewportTransform[1] * px) + (viewportTransform[3] * py) + viewportTransform[5],
    });
    const runCorners = [
      [ue, uf],
      [ue + (baselineUnit.x * runWidth), uf + (baselineUnit.y * runWidth)],
    ].flatMap(([px, py]) => [
      toDisplay(px + (upUnit.x * ascentLength), py + (upUnit.y * ascentLength)),
      toDisplay(px - (upUnit.x * descentLength), py - (upUnit.y * descentLength)),
    ]);
    const minX = Math.min(...runCorners.map((point) => point.x));
    const maxX = Math.max(...runCorners.map((point) => point.x));
    const minY = Math.min(...runCorners.map((point) => point.y));
    const maxY = Math.max(...runCorners.map((point) => point.y));
    const width = Math.max(1, maxX - minX);
    const height = Math.max(1, maxY - minY);

    spans.push({
      id: `span-${pageNumber}-${i}`,
      text: item.str,
      xRatio: clamp01(minX / viewport.width),
      yRatio: clamp01(minY / viewport.height),
      widthRatio: clamp(width / viewport.width, 0.001, 1),
      heightRatio: clamp(height / viewport.height, 0.001, 1),
      fontSizeRatio: clamp(fontSizePt / pageViewport.height, 0.004, 0.25),
      ascentRatio: clamp01(fontAscent / viewport.height),
      descentRatio: clamp01(fontDescent / viewport.height),
      fontName: item.fontName,
      fontFamilyHint: style?.fontFamily,
      pageHeightPt: pageViewport.height,
      transform: item.transform as number[],
    });
  }

  return { spans, pageCount: pdf.numPages, width: viewport.width, height: viewport.height, fonts };
}
