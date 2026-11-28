import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  type PDFPage,
} from 'pdf-lib';

/** Advance widths for one page font resource, in 1/1000 of an em. */
export interface PdfFontWidths {
  /** Type0 fonts address glyphs with two-byte codes (Identity-H and friends). */
  twoByte: boolean;
  widths: Map<number, number>;
  /** Width of a code the font does not list, in 1/1000 em. */
  defaultWidth: number;
}

function numberValue(value: unknown): number | undefined {
  return value instanceof PDFNumber ? value.asNumber() : undefined;
}

function cidNumber(value: unknown): number | undefined {
  return numberValue(value);
}

/**
 * Reads the W array of a Type0 descendant font. Widths decide where a redaction rect actually ends,
 * so an estimate that overcounts (two bytes read as two letters) deletes words to the left of the
 * rect.
 */
function readCidWidths(cidFont: PDFDict): PdfFontWidths {
  const dw = numberValue(cidFont.get(PDFName.of('DW'))) ?? 1000;
  const widths = new Map<number, number>();
  const w = cidFont.get(PDFName.of('W'));
  if (w instanceof PDFArray) {
    const items = w.asArray();
    let index = 0;
    while (index < items.length) {
      const first = cidNumber(items[index]);
      if (first === undefined) {
        index += 1;
        continue;
      }
      const next = items[index + 1];
      if (next instanceof PDFArray) {
        const list = next.asArray();
        for (let offset = 0; offset < list.length; offset += 1) {
          const width = numberValue(list[offset]);
          if (width !== undefined) {
            widths.set(first + offset, width);
          }
        }
        index += 2;
        continue;
      }
      const last = cidNumber(next);
      const width = numberValue(items[index + 2]);
      if (last !== undefined && width !== undefined) {
        for (let code = first; code <= last; code += 1) {
          widths.set(code, width);
        }
        index += 3;
        continue;
      }
      index += 1;
    }
  }
  return { twoByte: true, widths, defaultWidth: dw };
}

function readSimpleWidths(font: PDFDict): PdfFontWidths {
  const firstChar = numberValue(font.get(PDFName.of('FirstChar'))) ?? 0;
  const widths = new Map<number, number>();
  const list = font.get(PDFName.of('Widths'));
  if (list instanceof PDFArray) {
    list.asArray().forEach((entry, offset) => {
      const width = numberValue(entry);
      if (width !== undefined) {
        widths.set(firstChar + offset, width);
      }
    });
  }
  const descriptor = font.lookup(PDFName.of('FontDescriptor'));
  const missingWidth = descriptor instanceof PDFDict
    ? numberValue(descriptor.get(PDFName.of('MissingWidth')))
    : undefined;
  return { twoByte: false, widths, defaultWidth: missingWidth ?? 500 };
}

/** Per-font-resource widths for the fonts reachable from one page. */
export function readPageFontWidths(pdf: PDFDocument, page: PDFPage): Map<string, PdfFontWidths> {
  const result = new Map<string, PdfFontWidths>();
  const resources = page.node.Resources();
  const fonts = resources?.lookup(PDFName.of('Font'));
  if (!(fonts instanceof PDFDict)) {
    return result;
  }
  for (const key of fonts.keys()) {
    const font = fonts.lookup(key);
    if (!(font instanceof PDFDict)) {
      continue;
    }
    const subtype = String(font.get(PDFName.of('Subtype')) ?? '');
    const name = key.toString().replace(/^\//u, '');
    if (subtype.includes('Type0')) {
      const descendants = font.lookup(PDFName.of('DescendantFonts'));
      const cid = descendants instanceof PDFArray
        ? descendants.lookup(0)
        : undefined;
      result.set(name, cid instanceof PDFDict ? readCidWidths(cid) : { twoByte: true, widths: new Map(), defaultWidth: 1000 });
      continue;
    }
    result.set(name, readSimpleWidths(font));
  }
  return result;
}

/** Glyph codes of one raw text segment, honoring two-byte Type0 addressing. */
export function segmentGlyphCodes(segment: string, twoByte: boolean): number[] {
  if (!twoByte) {
    return Array.from(segment, (char) => char.codePointAt(0) ?? 0);
  }
  const codes: number[] = [];
  for (let index = 0; index + 1 < segment.length; index += 2) {
    codes.push((segment.charCodeAt(index) << 8) | segment.charCodeAt(index + 1));
  }
  return codes;
}
