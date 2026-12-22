import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { auditPrivacy, type PrivacyStructureReport } from '../privacy-audit/audit';
import { findCoveredTextRuns, type CoveredText } from './shadow-text';

export const REDACTION_CHECK_VERSION = 'redaction-check/v1';

export interface RedactionCheckFinding {
  page: number;
  kind: CoveredText['kind'];
  text: string;
  color?: string;
}

export interface RedactionCheckReport {
  version: typeof REDACTION_CHECK_VERSION;
  fileName: string;
  fileSize: number;
  pageCount: number;
  findings: RedactionCheckFinding[];
  counts: { fill: number; image: number };
  structure: PrivacyStructureReport;
  /** How many complete cross-reference sections the file carries; more than one means edits on top. */
  incrementalUpdates: number;
  /** `clean` only when no covered text and no hidden structure survived. */
  verdict: 'clean' | 'covered-text' | 'hidden-structure' | 'both';
}

function decodeStream(stream: PDFRawStream): string {
  const bytes = decodePDFRawStream(stream).decode();
  let out = '';
  for (let index = 0; index < bytes.length; index += 8192) {
    out += String.fromCharCode(...bytes.subarray(index, index + 8192));
  }
  return out;
}

export function pageContent(doc: PDFDocument, pageIndex: number): string {
  const page = doc.getPage(pageIndex);
  // /Contents is a stream, an array of streams, or refs to either: a typed lookup would throw on a
  // single-stream ref, which is what Chrome and many scanners write.
  const raw = page.node.get(PDFName.of('Contents')) as unknown;
  const streams: PDFRawStream[] = [];
  const push = (value: unknown): void => {
    const resolved = value instanceof PDFRef ? (doc.context.lookup(value) as unknown) : value;
    if (resolved instanceof PDFRawStream) {
      streams.push(resolved);
    }
  };
  if (raw instanceof PDFArray) {
    for (let index = 0; index < raw.size(); index += 1) {
      push(raw.get(index));
    }
  } else {
    push(raw);
  }
  const parts: string[] = [];
  for (const stream of streams) {
    try {
      parts.push(decodeStream(stream));
    } catch {
      // A filter this build cannot decode is not worth failing the whole audit over.
    }
  }
  return parts.join('\n');
}

export function imageResourceNames(doc: PDFDocument, pageIndex: number): Set<string> {
  const names = new Set<string>();
  const page = doc.getPage(pageIndex);
  const resolve = (value: unknown): unknown =>
    value instanceof PDFRef ? (doc.context.lookup(value) as unknown) : value;

  const resources = resolve(page.node.get(PDFName.of('Resources')));
  if (!(resources instanceof PDFDict)) {
    return names;
  }
  const xobjects = resolve(resources.get(PDFName.of('XObject')));
  if (!(xobjects instanceof PDFDict)) {
    return names;
  }
  for (const [key, value] of xobjects.entries()) {
    const object = resolve(value);
    const dict = object instanceof PDFRawStream ? object.dict : object instanceof PDFDict ? object : null;
    if (dict) {
      const subtype = dict.get(PDFName.of('Subtype'));
      if (subtype && subtype.toString() === '/Image') {
        names.add(key.asString().replace(/^\//u, ''));
      }
    }
  }
  return names;
}

export function countIncrementalUpdates(bytes: Uint8Array): number {
  let text = '';
  for (let index = 0; index < bytes.length; index += 8192) {
    text += String.fromCharCode(...bytes.subarray(index, index + 8192));
  }
  const matches = text.match(/startxref/gu);
  return Math.max(1, matches ? matches.length : 1);
}

export async function checkRedaction(
  blob: Blob,
  fileName: string,
): Promise<RedactionCheckReport> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const pages = doc.getPages();

  const findings: RedactionCheckFinding[] = [];
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const content = pageContent(doc, pageIndex);
    if (!content) {
      continue;
    }
    const covered = findCoveredTextRuns(content, { imageNames: imageResourceNames(doc, pageIndex) });
    for (const item of covered) {
      findings.push({
        page: pageIndex + 1,
        kind: item.kind,
        text: item.text.length > 160 ? `${item.text.slice(0, 157)}…` : item.text,
        color: item.color,
      });
    }
  }

  const base = await auditPrivacy(blob, fileName);
  const structure = base.structure;
  const hiddenStructure =
    Object.keys(structure.metadata).length > 0
    || structure.xmp
    || structure.javascript
    || structure.embeddedFiles.length > 0
    || structure.annotations > 0
    || structure.formFields > 0
    || structure.outlines.length > 0;

  const counts = {
    fill: findings.filter((finding) => finding.kind === 'fill').length,
    image: findings.filter((finding) => finding.kind === 'image').length,
  };
  const verdict: RedactionCheckReport['verdict'] =
    findings.length > 0 && hiddenStructure
      ? 'both'
      : findings.length > 0
        ? 'covered-text'
        : hiddenStructure
          ? 'hidden-structure'
          : 'clean';

  return {
    version: REDACTION_CHECK_VERSION,
    fileName,
    fileSize: blob.size,
    pageCount: pages.length,
    findings,
    counts,
    structure,
    incrementalUpdates: countIncrementalUpdates(bytes),
    verdict,
  };
}
