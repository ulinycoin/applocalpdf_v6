import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFRef, PDFString } from 'pdf-lib';

function decodeTitle(value: unknown): string {
  if (value instanceof PDFString || value instanceof PDFHexString) {
    try {
      return value.decodeText().trim();
    } catch {
      return value.toString().trim();
    }
  }
  return '';
}

function resolve(doc: PDFDocument, value: unknown): unknown {
  return value instanceof PDFRef ? doc.context.lookup(value) : value;
}

/**
 * Bookmark titles live outside page content, in the catalog's /Outlines tree. A whiteout or
 * redaction that removes the visible line does not touch them, so a reader can still read the
 * removed heading from the bookmarks panel.
 */
export function readOutlineTitles(doc: PDFDocument): string[] {
  const outlines = doc.catalog.get(PDFName.of('Outlines'));
  if (!outlines) {
    return [];
  }

  const titles: string[] = [];
  const seen = new Set<PDFDict>();

  const visit = (value: unknown): void => {
    const node = resolve(doc, value);
    if (!(node instanceof PDFDict) || seen.has(node)) {
      return;
    }
    seen.add(node);
    const title = decodeTitle(node.lookup(PDFName.of('Title')));
    if (title) {
      titles.push(title);
    }
    const first = node.get(PDFName.of('First'));
    if (first) {
      visit(first);
    }
    const next = node.get(PDFName.of('Next'));
    if (next) {
      visit(next);
    }
  };

  visit(outlines);
  return titles;
}

/**
 * Removes the whole /Outlines tree from the catalog and its indirect objects from the context, so
 * the bookmark titles cannot survive in the saved file as unreachable objects either. Returns the
 * number of bookmark entries removed.
 */
export function removeOutlines(doc: PDFDocument): number {
  const outlines = doc.catalog.get(PDFName.of('Outlines'));
  if (!outlines) {
    return 0;
  }

  const refs = new Set<PDFRef>();
  const seen = new Set<PDFDict>();
  let removed = 0;

  const visit = (value: unknown): void => {
    let nodeValue = value;
    if (nodeValue instanceof PDFRef) {
      refs.add(nodeValue);
      nodeValue = doc.context.lookup(nodeValue);
    }
    if (!(nodeValue instanceof PDFDict) || seen.has(nodeValue)) {
      return;
    }
    seen.add(nodeValue);
    if (nodeValue.has(PDFName.of('Title'))) {
      removed += 1;
    }
    const first = nodeValue.get(PDFName.of('First'));
    if (first) {
      visit(first);
    }
    const next = nodeValue.get(PDFName.of('Next'));
    if (next) {
      visit(next);
    }
  };

  visit(outlines);
  doc.catalog.delete(PDFName.of('Outlines'));
  for (const ref of refs) {
    doc.context.delete(ref);
  }
  return removed;
}
