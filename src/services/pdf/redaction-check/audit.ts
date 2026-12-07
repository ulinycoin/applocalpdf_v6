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
  const contents = (page.node.lookup(PDFName.of('Contents'), PDFArray) ?? page.node.get(PDFName.of('Contents'))) as unknown;
  const refs: PDFRef[] = [];
  const direct: PDFRawStream[] = [];
  const collect = (value: unknown): void => {
    if (value instanceof PDFRef) {
      refs.push(value);
    } else if (value instanceof PDFRawStream) {
      direct.push(value);
    }
  };
  if (contents instanceof PDFArray) {
    for (let index = 0; index < contents.size(); index += 1) {
      collect(contents.get(index));
    }
  } else if (contents instanceof PDFRef) {
    collect(contents);
  }
  const parts: string[] = [];
  for (const ref of refs) {
    const resolved = doc.context.lookup(ref) as unknown;
    if (resolved instanceof PDFRawStream) {
      parts.push(decodeStream(resolved));
    }
  }
  for (const stream of direct) {
    parts.push(decodeStream(stream));
  }
  return parts.join('\n');
}

export function imageResourceNames(doc: PDFDocument, pageIndex: number): Set<string> {
  const names = new Set<string>();
  const page = doc.getPage(pageIndex);
  const resources = page.node.lookup(PDFName.of('Resources'), PDFDict);
  if (!(resources instanceof PDFDict)) {
    return names;
  }
  const xobjects = resources.lookup(PDFName.of('XObject'), PDFDict);
  if (!(xobjects instanceof PDFDict)) {
    return names;
  }
  for (const [key, value] of xobjects.entries()) {
    const resolved = value instanceof PDFRef ? doc.context.lookup(value) : value;
    const dict = resolved instanceof PDFRawStream ? resolved.dict : resolved instanceof PDFDict ? resolved : null;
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
    || structure.formFields > 0;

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
