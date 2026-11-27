import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString } from 'pdf-lib';
import { extractPdfTextLayerSpans, type PdfTextLayerSpan } from '../pdf-text-layer-extractor';
import { detectPrivacyMatches, type PrivacyFindingKind } from './detectors';
import { buildSpanTextIndex, rectsForMatches, type PrivacyRedactionRect } from './span-rects';

export const PRIVACY_AUDIT_VERSION = 'privacy-audit/v1';

export interface PrivacyFinding {
  kind: PrivacyFindingKind;
  value: string;
  page: number;
  rects: PrivacyRedactionRect[];
}

export interface PrivacyStructureReport {
  metadata: Record<string, string>;
  xmp: boolean;
  javascript: boolean;
  embeddedFiles: string[];
  annotations: number;
  formFields: number;
  encrypted: boolean;
}

export interface PrivacyAuditReport {
  version: typeof PRIVACY_AUDIT_VERSION;
  fileName: string;
  fileSize: number;
  pageCount: number;
  scannedPages: number[];
  findings: PrivacyFinding[];
  counts: Record<PrivacyFindingKind, number>;
  structure: PrivacyStructureReport;
}

const EMPTY_COUNTS: Record<PrivacyFindingKind, number> = {
  email: 0,
  phone: 0,
  iban: 0,
  card: 0,
  'document-id': 0,
  'confidential-mark': 0,
};

function readMetadataName(dict: PDFDict, key: string): string {
  const value = dict.lookup(PDFName.of(key));
  if (!value) {
    return '';
  }
  // pdf-lib writes non-ASCII info strings as hex UTF-16BE, and `decodeText` handles both forms.
  const decodable = value as { decodeText?: () => string; toString: () => string };
  const text = typeof decodable.decodeText === 'function' ? decodable.decodeText() : decodable.toString();
  return text.replace(/^[<(]|[>)]$/gu, '').trim();
}

function collectEmbeddedFiles(catalog: PDFDict): string[] {
  const names = catalog.lookup(PDFName.of('Names'));
  if (!(names instanceof PDFDict)) {
    return [];
  }
  const tree = names.lookup(PDFName.of('EmbeddedFiles'));
  if (!(tree instanceof PDFDict)) {
    return [];
  }
  const namesArray = tree.lookup(PDFName.of('Names'));
  if (!(namesArray instanceof PDFArray)) {
    return [];
  }
  const out: string[] = [];
  for (let index = 0; index < namesArray.size(); index += 2) {
    const key = namesArray.lookup(index);
    if (key instanceof PDFString) {
      out.push(key.decodeText());
    }
  }
  return out;
}

function hasJavaScript(catalog: PDFDict, doc: PDFDocument): boolean {
  if (catalog.get(PDFName.of('OpenAction'))) {
    const action = catalog.lookup(PDFName.of('OpenAction'));
    if (action instanceof PDFDict && action.get(PDFName.of('JS'))) {
      return true;
    }
  }
  const names = catalog.lookup(PDFName.of('Names'));
  if (names instanceof PDFDict && names.get(PDFName.of('JavaScript'))) {
    return true;
  }
  if (catalog.get(PDFName.of('AA'))) {
    return true;
  }
  return doc.getPages().some((page) => Boolean(page.node.get(PDFName.of('AA'))));
}

function countAnnotations(doc: PDFDocument): number {
  let total = 0;
  for (const page of doc.getPages()) {
    const annotations = page.node.lookup(PDFName.of('Annots'));
    if (annotations instanceof PDFArray) {
      total += annotations.size();
    }
  }
  return total;
}

function readStructure(doc: PDFDocument): PrivacyStructureReport {
  const catalog = doc.catalog;
  const infoRef = doc.context.trailerInfo.Info;
  const info = infoRef ? doc.context.lookup(infoRef, PDFDict) : undefined;
  const metadata: Record<string, string> = {};
  for (const key of ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModificationDate']) {
    const value = info ? readMetadataName(info, key) : '';
    if (value) {
      metadata[key] = value;
    }
  }

  let formFields = 0;
  try {
    formFields = doc.getForm().getFields().length;
  } catch {
    formFields = 0;
  }

  const xmpEntry = catalog.lookup(PDFName.of('Metadata'));
  const xmp = xmpEntry instanceof PDFRawStream || xmpEntry instanceof PDFDict;

  return {
    metadata,
    xmp,
    javascript: hasJavaScript(catalog, doc),
    embeddedFiles: collectEmbeddedFiles(catalog),
    annotations: countAnnotations(doc),
    formFields,
    encrypted: false,
  };
}

async function collectPageTextSpans(bytes: Uint8Array, pageCount: number): Promise<PdfTextLayerSpan[][]> {
  const pages: PdfTextLayerSpan[][] = [];
  for (let page = 1; page <= pageCount; page += 1) {
    pages.push(await extractPdfTextLayerSpans(bytes, page));
  }
  return pages;
}

export async function auditPrivacy(blob: Blob, fileName = 'document.pdf'): Promise<PrivacyAuditReport> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/encrypt/iu.test(message)) {
      return {
        version: PRIVACY_AUDIT_VERSION,
        fileName,
        fileSize: bytes.byteLength,
        pageCount: 0,
        scannedPages: [],
        findings: [],
        counts: { ...EMPTY_COUNTS },
        structure: {
          metadata: {},
          xmp: false,
          javascript: false,
          embeddedFiles: [],
          annotations: 0,
          formFields: 0,
          encrypted: true,
        },
      };
    }
    throw error;
  }

  const structure = readStructure(doc);
  const pageCount = doc.getPageCount();
  const pageSpans = await collectPageTextSpans(bytes, pageCount);

  const findings: PrivacyFinding[] = [];
  const counts = { ...EMPTY_COUNTS };
  const scannedPages: number[] = [];

  pageSpans.forEach((spans, index) => {
    const page = index + 1;
    if (spans.length === 0) {
      scannedPages.push(page);
      return;
    }
    const textIndex = buildSpanTextIndex(spans);
    const matches = detectPrivacyMatches(textIndex.text);
    for (const match of matches) {
      const rects = rectsForMatches(textIndex, [match], page);
      if (rects.length === 0) {
        continue;
      }
      counts[match.kind] += 1;
      findings.push({ kind: match.kind, value: match.value, page, rects });
    }
  });

  return {
    version: PRIVACY_AUDIT_VERSION,
    fileName,
    fileSize: bytes.byteLength,
    pageCount,
    scannedPages,
    findings,
    counts,
    structure,
  };
}
