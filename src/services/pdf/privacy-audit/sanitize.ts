import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef } from 'pdf-lib';
import type { WorkerStudioRectEditElement } from '../../../core/types/contracts';
import { applyStudioTextEditsToPdfBytes } from '../studio-text-edit-applier';
import type { PrivacyRedactionRect } from './span-rects';
import { removeOutlines } from '../pdf-outlines';

export interface PrivacySanitizeResult {
  bytes: Uint8Array;
  removedRects: number;
  touchedPages: number[];
  structure: {
    metadataCleared: number;
    xmp: boolean;
    javascript: boolean;
    embeddedFiles: number;
    annotations: number;
    formFields: boolean;
    outlines: number;
  };
}

// The page background is white on the documents this tool targets; a white cover reads as a gap in
// the text instead of a black bar the founder rejected. The text itself is already removed.
const COVER_FILL = '#FFFFFF';

function rectElement(rect: PrivacyRedactionRect, pageIndex: number, index: number): WorkerStudioRectEditElement {
  return {
    id: `privacy-${pageIndex + 1}-${index}`,
    type: 'rect',
    x: rect.xRatio,
    y: rect.yRatio,
    w: rect.widthRatio,
    h: rect.heightRatio,
    fill: COVER_FILL,
    stroke: 'none',
    strokeWidth: 0,
    opacity: 1,
  };
}

function stripStructure(pdf: PDFDocument): PrivacySanitizeResult['structure'] {
  const catalog = pdf.catalog;
  const outlines = removeOutlines(pdf);
  let metadataCleared = 0;
  const infoRef = pdf.context.trailerInfo.Info;
  if (infoRef instanceof PDFRef) {
    const info = pdf.context.lookup(infoRef);
    if (info instanceof PDFDict) {
      metadataCleared = info.keys().length;
    }
    pdf.context.assign(infoRef, pdf.context.obj({}));
  }

  const xmp = Boolean(catalog.get(PDFName.of('Metadata')));
  catalog.delete(PDFName.of('Metadata'));

  const openAction = catalog.lookup(PDFName.of('OpenAction'));
  const javascript = Boolean(catalog.get(PDFName.of('OpenAction'))) || Boolean(catalog.get(PDFName.of('AA')));
  if (openAction) {
    catalog.delete(PDFName.of('OpenAction'));
  }
  catalog.delete(PDFName.of('AA'));

  const names = catalog.lookup(PDFName.of('Names'));
  let embeddedFiles = 0;
  if (names instanceof PDFDict) {
    const tree = names.lookup(PDFName.of('EmbeddedFiles'));
    if (tree instanceof PDFDict) {
      const embeddedNames = tree.lookup(PDFName.of('Names'));
      embeddedFiles = embeddedNames instanceof PDFArray ? Math.floor(embeddedNames.size() / 2) : 1;
    }
    names.delete(PDFName.of('JavaScript'));
    names.delete(PDFName.of('EmbeddedFiles'));
  }

  let annotations = 0;
  for (const page of pdf.getPages()) {
    const pageAnnots = page.node.lookup(PDFName.of('Annots'));
    if (pageAnnots instanceof PDFArray) {
      annotations += pageAnnots.size();
    }
    page.node.delete(PDFName.of('Annots'));
  }

  let formFields = false;
  try {
    const form = pdf.getForm();
    const fields = form.getFields();
    formFields = fields.length > 0;
    if (formFields) {
      form.flatten();
    }
  } catch {
    formFields = false;
  }
  catalog.delete(PDFName.of('AcroForm'));

  return { metadataCleared, xmp, javascript, embeddedFiles, annotations, formFields, outlines };
}

/**
 * Removes every audited finding from the text layer, then drops the structure that survives a plain
 * page copy: author metadata, XMP, open actions, scripts, attachments, annotations and form fields.
 * The leftover text itself is removed by the editor's whiteout path, so the same operator matching and
 * cover painting are used, not a second implementation.
 */
export async function sanitizePrivacyBytes(
  sourceBytes: Uint8Array,
  rects: readonly PrivacyRedactionRect[],
): Promise<PrivacySanitizeResult> {
  const byPage = new Map<number, PrivacyRedactionRect[]>();
  for (const rect of rects) {
    const pageIndex = rect.pageIndex - 1;
    const list = byPage.get(pageIndex) ?? [];
    list.push(rect);
    byPage.set(pageIndex, list);
  }

  // Structure goes first. Flattening a form appends the widget appearance streams to the page content,
  // and a white widget background painted after the cover would hide it — the page then looks like the
  // text was simply deleted. The covers have to be the last thing drawn on every page.
  const pdf = await PDFDocument.load(sourceBytes, { updateMetadata: false });
  const structure = stripStructure(pdf);
  let bytes = await pdf.save();
  let removedRects = 0;
  const touchedPages = [...byPage.keys()].sort((left, right) => left - right);
  for (const pageIndex of touchedPages) {
    const elements = (byPage.get(pageIndex) ?? []).map((rect, index) => rectElement(rect, pageIndex, index));
    // One rect per pass: the stream bookkeeping inside the applier loses the offset of a run once an
    // earlier rect in the same call has already rewritten the content stream, so the second cover was
    // painted while its text stayed in the file. A fresh load per rect costs a few milliseconds.
    for (const element of elements) {
      const applied = await applyStudioTextEditsToPdfBytes({
        sourceBytes: bytes,
        pageIndex,
        elements: [element],
        preserveMetadata: false,
      });
      bytes = applied.outputBytes;
      removedRects += 1;
    }
  }

  return { bytes, removedRects, touchedPages, structure };
}

/**
 * Last resort when a narrower rect left text behind: the finding survived, so the whole line band is
 * removed. Wider cover is visible to the user and the report says which pages lost a line.
 */
export function widenToLineBand(rects: readonly PrivacyRedactionRect[]): PrivacyRedactionRect[] {
  return rects.map((rect) => ({
    ...rect,
    xRatio: 0,
    widthRatio: 1,
    yRatio: Math.max(0, rect.yRatio - 0.01),
    heightRatio: Math.min(1, rect.heightRatio + 0.02),
  }));
}
