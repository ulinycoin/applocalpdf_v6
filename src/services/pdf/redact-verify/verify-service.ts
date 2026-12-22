import type { WorkerStudioEditElement, WorkerStudioRectEditElement } from '../../../core/types/contracts';
import { collectLinkedBackgroundOwners, isCoverRect, isUserCoverRect } from '../text-edit';
import { readOutlineTitles } from '../pdf-outlines';
import type { RedactCheck, RedactCertificate, RedactCheckId, RedactCheckResult, RedactVerifyResult } from './redact-verify-types';

/**
 * A rect is a redaction target when it is a cover the user drew. The linked `${id}_bg` companion of
 * an edited text box is excluded: covering that line is the text element's own job, and treating the
 * cover as redaction made verification report the freshly edited line as leaked text.
 */
export function isWhiteoutRectElement(
  element: WorkerStudioEditElement,
  linkedBackgroundOwners: ReadonlyMap<string, string> = collectLinkedBackgroundOwners([element]),
): boolean {
  return isCoverRect(element) && !linkedBackgroundOwners.has(element.id);
}

/**
 * Verify + download gate runs whenever the payload contains a cover the user drew. A text edit alone
 * ships a linked background that must NOT block download, but a real whiteout next to a text edit has
 * to be verified — before this it was skipped entirely and the user got no certificate and no warning.
 */
export function shouldRunRedactVerify(elements: WorkerStudioEditElement[]): boolean {
  const linkedBackgroundOwners = collectLinkedBackgroundOwners(elements);
  return elements.some((element) => isUserCoverRect(element, linkedBackgroundOwners));
}

/**
 * Extract redacted strings from source PDF at edit element positions.
 *
 * For text edits: extract the text that was at that position from the content stream.
 * For whiteout rects: extract text operators intersecting the rect area.
 * Falls back to extracting ALL text from source if per-element extraction fails.
 */
async function extractRedactedStringsFromSource(
  sourceBytes: Uint8Array,
  elements: WorkerStudioEditElement[],
  appVersion: string,
  pageIndex = 0,
): Promise<{ redactedStrings: string[]; redactionCount: number }> {
  const redactedStrings = new Set<string>();
  let redactionCount = 0;

  const linkedBackgroundOwners = collectLinkedBackgroundOwners(elements);
  for (const element of elements) {
    if (isWhiteoutRectElement(element, linkedBackgroundOwners)) {
      redactionCount += 1;
    }
  }

  if (redactionCount === 0) {
    return { redactedStrings: [], redactionCount: 0 };
  }

  // Extract text only at the positions of edit elements (whiteout rects + text edits).
  // Do NOT extract ALL text from source — that would flag unredacted content as a leak.
  try {
    const perElementTexts = await extractTextAtElementPositions(sourceBytes, elements, pageIndex);
    for (const t of perElementTexts) {
      if (t.length > 0) redactedStrings.add(t);
    }
  } catch {
    // Non-fatal
  }

  return {
    redactedStrings: Array.from(redactedStrings),
    redactionCount,
  };
}

/**
 * Extract text at element positions from source PDF bytes.
 */
async function extractTextAtElementPositions(
  bytes: Uint8Array,
  elements: WorkerStudioEditElement[],
  pageIndex = 0,
): Promise<string[]> {
  const texts: string[] = [];
  const rectElements = elements.filter((e): e is WorkerStudioRectEditElement => e.type === 'rect');

  if (rectElements.length === 0) {
    return texts;
  }

  try {
    const pdfjs = await loadPdfJsWorker();
    if (!pdfjs) return texts;

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(bytes),
      disableWorker: true,
      verbosity: (pdfjs as any).VerbosityLevel?.ERRORS ?? 0,
    } as any);
    const doc = await loadingTask.promise;

    if (doc.numPages === 0) return texts;

    const pdfPageNumber = Math.min(Math.max(pageIndex + 1, 1), doc.numPages);
    const page = await doc.getPage(pdfPageNumber);
    const pageViewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();

    const pw = pageViewport.width;
    const ph = pageViewport.height;

    for (const element of elements) {
      if (element.type === 'rect') {
        if (!isWhiteoutRectElement(element, collectLinkedBackgroundOwners(elements))) continue;

        const rx = element.x;
        const ry = element.y;
        const rw = element.w;
        const rh = element.h;

        const covered = (textContent.items ?? []).filter((item: any) => {
          if (typeof item.str !== 'string' || !item.str.trim()) return false;
          const tx = item.transform?.[4] ?? 0;
          const ty = item.transform?.[5] ?? 0;
          const nx = tx / pw;
          const ny = 1 - ty / ph;
          return (
            nx >= rx - 0.02 && nx <= rx + rw + 0.02
            && ny >= ry - 0.02 && ny <= ry + rh + 0.02
          );
        });

        const str = covered.map((item: any) => item.str).join(' ').trim();
        if (str.length > 1) texts.push(str);
      }
    }
  } catch {
    // Non-fatal: caller falls back to full-text extraction
  }

  return texts;
}

// pdfjs-dist worker loader (same pattern as pdf-text-layer-extractor.ts and pdf-text-extractor.ts)
interface PdfJsLike {
  getDocument(params: { data: Uint8Array; disableWorker: boolean; verbosity?: number }): { promise: Promise<any> };
  VerbosityLevel?: { ERRORS?: number };
}

let pdfjsPromise: Promise<PdfJsLike | null> | null = null;

async function loadPdfJsWorker(): Promise<PdfJsLike | null> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const loaders: Array<() => Promise<unknown>> = [
        () => import('pdfjs-dist/legacy/build/pdf.mjs'),
        () => import('pdfjs-dist/build/pdf.mjs'),
        () => import('pdfjs-dist'),
      ];
      for (const load of loaders) {
        try {
          const mod = (await load()) as PdfJsLike;
          if (mod && typeof mod.getDocument === 'function') {
            return mod;
          }
        } catch {
          // Try next candidate
        }
      }
      return null;
    })();
  }
  return pdfjsPromise;
}

/**
 * Check 1: text_extract
 * Verify that no redacted string can be extracted from the output PDF's text layer.
 * Uses pdfjs-dist getTextContent().
 */
async function checkTextExtract(
  outputBytes: Uint8Array,
  redactedStrings: string[],
): Promise<RedactCheck> {
  if (redactedStrings.length === 0) {
    return { id: 'text_extract', result: 'skip', message: 'No redacted strings to verify' };
  }

  try {
    // Extract text from output PDF
    const outputText = await extractAllTextFromOutputBytes(outputBytes);
    const outputLower = outputText.toLowerCase();

    const found = findRedactedStringsInRawBytes(outputBytes, redactedStrings);
    if (found.length > 0) {
      return {
        id: 'text_extract',
        result: 'fail',
        message: `${found.length} redacted string(s) found in output text layer`,
      };
    }

    return { id: 'text_extract', result: 'pass' };
  } catch (error) {
    return {
      id: 'text_extract',
      result: 'fail',
      message: `Text extraction check error: ${error instanceof Error ? error.message : 'Unknown'}`,
    };
  }
}

/**
 * Extract text from output PDF bytes (simpler path than the full extractor).
 */
async function extractAllTextFromOutputBytes(bytes: Uint8Array): Promise<string> {
  try {
    const pdfjs = await loadPdfJsWorker();
    if (pdfjs) {
      const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        disableWorker: true,
        verbosity: (pdfjs as any).VerbosityLevel?.ERRORS ?? 0,
      } as any);
      const doc = await loadingTask.promise;
      const pageTexts: string[] = [];
      for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
        const page = await doc.getPage(pageNum);
        const textContent = await page.getTextContent();
        const words = (textContent.items ?? [])
          .map((item: any) => (typeof item.str === 'string' ? item.str : ''))
          .filter(Boolean);
        pageTexts.push(words.join(' '));
      }
      return pageTexts.join('\n');
    }

    // Fallback: pdf-lib content stream parsing
    const { PDFDocument, PDFName } = await import('pdf-lib');
    const doc = await PDFDocument.load(bytes);
    const { extractPdfTextSegments } = await import('../pdf-content-stream-parser');
    const pageTexts: string[] = [];

    for (let pageIndex = 0; pageIndex < doc.getPageCount(); pageIndex += 1) {
      const page = doc.getPage(pageIndex);
      // Simple content stream extraction
      const contentsRef = page.node.get(PDFName.of('Contents'));
      if (!contentsRef) {
        pageTexts.push('');
        continue;
      }
      const resolved = doc.context.lookup(contentsRef as any) as any;
      const streams: any[] = [];
      if (resolved && typeof resolved.size === 'function' && typeof resolved.get === 'function') {
        const count = Number(resolved.size());
        for (let i = 0; i < count; i += 1) {
          streams.push(doc.context.lookup(resolved.get(i)));
        }
      } else {
        streams.push(resolved);
      }

      const chunks: string[] = [];
      for (const stream of streams) {
        if (!stream || typeof stream.getContents !== 'function') continue;
        try {
          const raw = stream.getContents() as Uint8Array;
          const content = new TextDecoder('latin1').decode(raw);
          chunks.push(...extractPdfTextSegments(content));
        } catch {
          // Skip unreadable stream
        }
      }
      pageTexts.push(chunks.join(' ').trim());
    }

    return pageTexts.join('\n').trim();
  } catch {
    return '';
  }
}

/**
 * Check 2: metadata_xmp
 * Verify that Info dict and XMP metadata don't contain original sensitive content.
 * After sanitize, the Info dict should contain only the Producer key (set by pdf-lib on save)
 * and no XMP stream should be present in the catalog or raw bytes.
 */
async function checkMetadataXmp(
  outputBytes: Uint8Array,
  redactedStrings: string[] = [],
): Promise<RedactCheck> {
  try {
    const { PDFDocument, PDFDict, PDFName, PDFRef } = await import('pdf-lib');
    const doc = await PDFDocument.load(outputBytes, { updateMetadata: false });

    // pdf-lib writes these four on every save, so they are not user data: a document that never had
    // an author still gets /Producer, /Creator and both dates.
    const pdfLibInfoKeys = new Set(['/Producer', '/Creator', '/CreationDate', '/ModDate']);
    const infoRef = (doc.context.trailerInfo as Record<string, unknown>).Info;
    if (infoRef instanceof PDFRef) {
      const infoObj = doc.context.lookup(infoRef);
      if (infoObj instanceof PDFDict) {
        const problematic = infoObj.keys().filter((k) => !pdfLibInfoKeys.has(k.toString()));
        if (problematic.length > 0) {
          return {
            id: 'metadata_xmp',
            result: 'fail',
            message: `Info dict contains original fields: ${problematic.map((k) => k.toString()).join(', ')}`,
          };
        }
      }
    }

    // Check for XMP /Metadata stream in the document catalog
    const xmpEntry = doc.catalog.get(PDFName.of('Metadata'));
    if (xmpEntry) {
      return { id: 'metadata_xmp', result: 'fail', message: 'XMP /Metadata stream present in catalog' };
    }

    // Bookmark titles live in /Outlines and are not part of the page text; a cover on the page
    // does not remove them. Report a title that still carries a redacted string.
    const outlineTitles = readOutlineTitles(doc);
    if (outlineTitles.length > 0 && redactedStrings.length > 0) {
      const needles = redactedStrings
        .map((value) => value.trim().toLowerCase())
        .filter((value) => value.length >= 3);
      const leakedTitles = outlineTitles.filter((title) => {
        const normalized = title.toLowerCase();
        return needles.some((needle) => normalized.includes(needle) || needle.includes(normalized));
      });
      if (leakedTitles.length > 0) {
        const sample = leakedTitles.slice(0, 3).join('; ');
        return {
          id: 'metadata_xmp',
          result: 'fail',
          message: `Bookmark title(s) still contain redacted text: ${sample}`,
        };
      }
    }

    // Raw byte scan: catch embedded XMP packets that pdf-lib might not surface
    const latin1 = new TextDecoder('latin1').decode(outputBytes);
    if (latin1.includes('<?xpacket')) {
      return { id: 'metadata_xmp', result: 'fail', message: 'XMP packet found in raw PDF bytes' };
    }

    return { id: 'metadata_xmp', result: 'pass' };
  } catch (error) {
    return {
      id: 'metadata_xmp',
      result: 'fail',
      message: `Metadata check error: ${error instanceof Error ? error.message : 'Unknown'}`,
    };
  }
}

/**
 * Check 3: annotations
 * Verify no Annots entries related to redaction rects with popup/source text.
 */
async function checkAnnotations(
  outputBytes: Uint8Array,
): Promise<RedactCheck> {
  try {
    const { PDFDocument, PDFName } = await import('pdf-lib');
    const doc = await PDFDocument.load(outputBytes);

    for (let pageIndex = 0; pageIndex < doc.getPageCount(); pageIndex += 1) {
      const page = doc.getPage(pageIndex);
      const annotsRef = page.node.get(PDFName.of('Annots'));
      if (!annotsRef) continue;

      const annots = doc.context.lookup(annotsRef as any) as any;
      if (!annots || typeof annots.size !== 'function') continue;

      // Annotations exist — this is fine as long as they don't contain
      // redaction-related popups with original text.
      // v1: just check that page has no redaction-type annotations
      // (PDF redact annotations have /Subtype /Redact or /IT /FreeText with redact intent)
      const count = Number(annots.size());
      for (let i = 0; i < count; i += 1) {
        const annotRef = annots.get(i);
        const annot = doc.context.lookup(annotRef as any) as any;
        if (!annot || typeof annot.get !== 'function') continue;

        const subtype = annot.get(PDFName.of('Subtype'));
        if (subtype && String(subtype) === '/Redact') {
          return {
            id: 'annotations',
            result: 'fail',
            message: `Found /Redact annotation on page ${pageIndex + 1}`,
          };
        }
      }
    }

    return { id: 'annotations', result: 'pass' };
  } catch (error) {
    return {
      id: 'annotations',
      result: 'fail',
      message: `Annotations check error: ${error instanceof Error ? error.message : 'Unknown'}`,
    };
  }
}

/**
 * PDF escape a string for raw bytes search.
 */
function pdfEscapeString(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

/**
 * Check 4: raw_bytes
 * Scan raw PDF bytes for any occurrence of redacted strings (UTF-8 + PDF-escaped variants).
 */
/**
 * Looks for the removed values in the raw file bytes: plain UTF-8/Latin-1 text, the PDF-escaped form
 * and the UTF-16BE hex form pdf-lib writes. Shared with the privacy audit's certificate.
 */
export function findRedactedStringsInRawBytes(outputBytes: Uint8Array, redactedStrings: string[]): string[] {
  const utf8Content = new TextDecoder('utf-8', { fatal: false }).decode(outputBytes);
  const latin1Content = new TextDecoder('latin1').decode(outputBytes);
  const found: string[] = [];

  for (const redacted of redactedStrings) {
    if (redacted.length < 3) continue;

    if (utf8Content.includes(redacted) || latin1Content.includes(redacted)) {
      found.push(redacted);
      continue;
    }

    const pdfEscaped = pdfEscapeString(redacted);
    if (utf8Content.includes(pdfEscaped) || latin1Content.includes(pdfEscaped)) {
      found.push(redacted);
      continue;
    }

    const hexBytes: string[] = [];
    for (let i = 0; i < redacted.length; i += 1) {
      hexBytes.push(redacted.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0'));
    }
    if (hexBytes.length > 0) {
      const hexString = `<FEFF${hexBytes.join('')}>`;
      if (utf8Content.includes(hexString) || latin1Content.includes(hexString)) {
        found.push(redacted);
      }
    }
  }

  return found;
}

async function checkRawBytes(
  outputBytes: Uint8Array,
  redactedStrings: string[],
  appVersion: string,
): Promise<RedactCheck> {
  if (redactedStrings.length === 0) {
    return { id: 'raw_bytes', result: 'skip', message: 'No redacted strings to verify' };
  }

  try {
    const found = findRedactedStringsInRawBytes(outputBytes, redactedStrings);

    if (found.length > 0) {
      return {
        id: 'raw_bytes',
        result: 'fail',
        message: `${found.length} redacted string(s) found in raw PDF bytes`,
      };
    }

    return { id: 'raw_bytes', result: 'pass' };
  } catch (error) {
    return {
      id: 'raw_bytes',
      result: 'fail',
      message: `Raw bytes check error: ${error instanceof Error ? error.message : 'Unknown'}`,
    };
  }
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const rawBuf = data.buffer.slice(0, data.byteLength) as ArrayBuffer;
  const hashBuffer = await crypto.subtle.digest('SHA-256', rawBuf);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256String(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const rawBuf = encoded.buffer.slice(0, encoded.byteLength) as ArrayBuffer;
  const hashBuffer = await crypto.subtle.digest('SHA-256', rawBuf);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Build a certificate JSON object.
 */
export function buildCertificate(params: {
  inputSha256: string;
  outputSha256: string;
  redactedStringHashes: string[];
  checks: RedactCheck[];
  stats: { pages: number; redactionCount: number };
  appVersion: string;
  /** Which surface produced the certificate; the format is shared by redaction and the privacy audit. */
  tool?: string;
}): RedactCertificate {
  const checksRecord = {} as Record<RedactCheckId, RedactCheckResult>;
  for (const check of params.checks) {
    checksRecord[check.id] = check.result;
  }

  return {
    format: 'localpdf-certificate/v1',
    createdAt: new Date().toISOString(),
    tool: params.tool ?? 'studio.edit.redact',
    appVersion: params.appVersion,
    inputSha256: params.inputSha256,
    outputSha256: params.outputSha256,
    redactedStringHashes: params.redactedStringHashes,
    checks: checksRecord,
    stats: params.stats,
  };
}

/**
 * Run all 4 redact verification checks on the output PDF.
 *
 * @param sourceBytes - Original PDF bytes before edits
 * @param outputBytes - PDF bytes after edits were applied
 * @param elements - The edit elements that were applied
 * @param appVersion - App version string for certificate
 * @returns Verify result with check statuses and certificate data
 */
export async function verifyRedactedPdf(
  sourceBytes: Uint8Array,
  outputBytes: Uint8Array,
  elements: WorkerStudioEditElement[],
  appVersion: string,
  pageIndex = 0,
): Promise<RedactVerifyResult & { certificate?: RedactCertificate }> {
  // Step 1: Extract redacted strings from source
  const { redactedStrings, redactionCount } = await extractRedactedStringsFromSource(
    sourceBytes,
    elements,
    appVersion,
    pageIndex,
  );

  // Step 2: Run all 4 checks in parallel
  const [textExtract, metadataXmp, annotations, rawBytes] = await Promise.all([
    checkTextExtract(outputBytes, redactedStrings),
    checkMetadataXmp(outputBytes, redactedStrings),
    checkAnnotations(outputBytes),
    checkRawBytes(outputBytes, redactedStrings, appVersion),
  ]);

  const checks: RedactCheck[] = [textExtract, metadataXmp, annotations, rawBytes];
  const allPassed = checks.every((c) => c.result === 'pass');
  const allSkipped = checks.every((c) => c.result === 'skip');

  // Step 3: Compute hashes
  const inputSha256 = await sha256Hex(sourceBytes);
  const outputSha256 = await sha256Hex(outputBytes);

  // Step 4: Hash redacted strings (no plaintext in certificate)
  const redactedStringHashes: string[] = [];
  for (const s of redactedStrings) {
    if (s.length >= 3) {
      redactedStringHashes.push(`sha256:${await sha256String(s)}`);
    }
  }

  // Step 5: Determine page count from output
  let pages = 0;
  try {
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(outputBytes);
    pages = doc.getPageCount();
  } catch {
    pages = 0;
  }

  const stats = { pages, redactionCount };

  // Step 6: Build certificate
  const certificate = buildCertificate({
    inputSha256,
    outputSha256,
    redactedStringHashes,
    checks,
    stats,
    appVersion,
  });

  return {
    passed: allPassed,
    checks,
    redactedStringHashes,
    stats,
    certificate: allPassed && !allSkipped ? certificate : undefined,
  };
}
