import { GlobalRegistry } from '../registry/global-registry';
import type { IFileSystem, IWorkerCommand, IWorkerEvent } from '../types/contracts';
import { resolveSpanFontInfo } from '../../services/pdf/studio-text-layer-fonts';
import { getPdfPageCountFromBytes } from '../pdf/page-count';
import { extractTextLayerForPreview } from '../../services/pdf/pdf-text-layer-extractor';
import { scanPdfImageCandidatesFromBlob } from '../../services/pdf/pdf-image-extractor';
import { createQpdfWasmEngine } from '../../services/pdf/qpdf-wasm-engine';
import { applyStudioTextEditsToPdfBytes } from '../../services/pdf/studio-text-edit-applier';
import { normalizeAndValidateStudioEditRequest } from '../../services/pdf/studio-text-edit-validation';
import { toProtectInputError } from '../../services/pdf/protect-error-messages';
import { shouldRunRedactVerify, verifyRedactedPdf } from '../../services/pdf/redact-verify';

export interface WorkerRuntimeDeps {
  registry: GlobalRegistry;
  fs: IFileSystem;
}

/**
 * The editor asks for a text layer for every page it shows, and probing the real font name used to
 * re-load the whole document through pdf-lib on each request — a second xref parse per page view,
 * paid again on every click in a large file. Content of a given file id never changes (an edit writes
 * a new file id), so the parsed document can be cached; the caps keep one big file from pinning memory
 * for the whole session.
 */
const FONT_PROBE_CACHE_LIMIT = 2;
const FONT_PROBE_CACHE_MAX_BYTES = 32 * 1024 * 1024;

async function loadPdfDocumentForFontProbe(bytes: Uint8Array) {
  const { PDFDocument } = await import('pdf-lib');
  return PDFDocument.load(bytes);
}

type FontProbeDocument = Awaited<ReturnType<typeof loadPdfDocumentForFontProbe>>;

const fontProbeCache = new Map<string, FontProbeDocument>();

async function loadPdfDocumentCached(fileId: string, bytes: Uint8Array): Promise<FontProbeDocument> {
  const cached = fontProbeCache.get(fileId);
  if (cached) {
    return cached;
  }

  const document = await loadPdfDocumentForFontProbe(bytes);
  if (bytes.byteLength <= FONT_PROBE_CACHE_MAX_BYTES) {
    fontProbeCache.set(fileId, document);
    while (fontProbeCache.size > FONT_PROBE_CACHE_LIMIT) {
      const oldest = fontProbeCache.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      fontProbeCache.delete(oldest);
    }
  }
  return document;
}

export async function executeWorkerCommand(
  command: IWorkerCommand,
  deps: WorkerRuntimeDeps,
  onProgress?: (event: IWorkerEvent) => void,
): Promise<IWorkerEvent> {
  try {
    if (command.payload.type === 'GET_PDF_PAGE_COUNT') {
      const commandStartedAt = Date.now();
      const { fileId, bytes, mimeType } = command.payload.payload;
      const emitDiagnostic = (stage: string, durationMs?: number, note?: string): void => {
        onProgress?.({
          id: command.id,
          type: 'EVENT',
          payload: {
            type: 'DIAGNOSTIC',
            payload: { channel: 'PAGE_COUNT', stage, fileId, durationMs, note },
          },
        });
      };

      emitDiagnostic('WORKER_COMMAND_RECEIVED');
      let pdfBytes = bytes;
      let effectiveMimeType = mimeType;
      if (pdfBytes === undefined) {
        const readStartedAt = Date.now();
        emitDiagnostic('WORKER_FS_READ_START');
        const entry = await deps.fs.read(fileId);
        emitDiagnostic('WORKER_FS_READ_DONE', Date.now() - readStartedAt);
        const typeStartedAt = Date.now();
        emitDiagnostic('WORKER_GET_TYPE_START');
        effectiveMimeType = await entry.getType();
        emitDiagnostic('WORKER_GET_TYPE_DONE', Date.now() - typeStartedAt, effectiveMimeType);
        const blobStartedAt = Date.now();
        emitDiagnostic('WORKER_GET_BLOB_START');
        const blob = await entry.getBlob();
        emitDiagnostic('WORKER_GET_BLOB_DONE', Date.now() - blobStartedAt);
        const bufferStartedAt = Date.now();
        emitDiagnostic('WORKER_ARRAY_BUFFER_START');
        pdfBytes = new Uint8Array(await blob.arrayBuffer());
        emitDiagnostic('WORKER_ARRAY_BUFFER_DONE', Date.now() - bufferStartedAt, `${pdfBytes.byteLength} bytes`);
      } else {
        emitDiagnostic('WORKER_INLINE_BYTES_RECEIVED', undefined, `${pdfBytes.byteLength} bytes`);
      }
      const parseStartedAt = Date.now();
      emitDiagnostic('WORKER_PARSE_START');
      const pageCount = await getPdfPageCountFromBytes(pdfBytes, effectiveMimeType);
      emitDiagnostic('WORKER_PARSE_DONE', Date.now() - parseStartedAt, `pages=${pageCount}`);
      emitDiagnostic('WORKER_COMMAND_DONE', Date.now() - commandStartedAt);
      return {
        id: command.id,
        type: 'EVENT',
        payload: { type: 'PAGE_COUNT_RESULT', payload: { fileId, pageCount } },
      };
    }

    if (command.payload.type === 'GET_PDF_TEXT_LAYER') {
      const { fileId, pageNumber, bytes } = command.payload.payload;
      let pdfBytes = bytes;
      if (pdfBytes === undefined) {
        const entry = await deps.fs.read(fileId);
        const blob = await entry.getBlob();
        pdfBytes = new Uint8Array(await blob.arrayBuffer());
      }
      const layer = await extractTextLayerForPreview(pdfBytes, pageNumber);
      // pdf.js reports a generic family and an internal font id, which made every clicked line seed
      // as regular Helvetica. The content stream knows the real name and fill colour; this is
      // best-effort and never blocks the layer.
      let spans = layer.spans;
      try {
        // A payload that carries its own bytes is not tied to the file id, so it must never read the
        // cache: only content fetched from the VFS under that id is safe to reuse.
        const pdf = bytes === undefined
          ? await loadPdfDocumentCached(fileId, new Uint8Array(pdfBytes))
          : await loadPdfDocumentForFontProbe(new Uint8Array(pdfBytes));
        const fontInfo = await resolveSpanFontInfo({ pdf, pageIndex: pageNumber - 1, spans: layer.spans });
        spans = layer.spans.map((span) => ({ ...span, ...(fontInfo.get(span.id) ?? {}) }));
      } catch {
        // keep the pdf.js hints
      }
      return {
        id: command.id,
        type: 'EVENT',
        payload: {
          type: 'TEXT_LAYER_RESULT',
          payload: {
            fileId,
            pageNumber,
            spans,
            width: layer.width,
            height: layer.height,
            pageCount: layer.pageCount,
            fonts: layer.fonts ?? [],
          },
        },
      };
    }

    if (command.payload.type === 'GET_PDF_IMAGE_CANDIDATES') {
      const { fileId, pageNumber, bytes } = command.payload.payload;
      let pdfBytes = bytes;
      if (pdfBytes === undefined) {
        const entry = await deps.fs.read(fileId);
        const blob = await entry.getBlob();
        pdfBytes = new Uint8Array(await blob.arrayBuffer());
      }
      const stableBytes = new Uint8Array(pdfBytes.byteLength);
      stableBytes.set(pdfBytes);
      const candidates = await scanPdfImageCandidatesFromBlob(
        new Blob([stableBytes.buffer], { type: 'application/pdf' }),
        { pageNumbers: [pageNumber] },
      );
      return {
        id: command.id,
        type: 'EVENT',
        payload: { type: 'IMAGE_CANDIDATES_RESULT', payload: { fileId, pageNumber, candidates } },
      };
    }

    if (command.payload.type === 'APPLY_STUDIO_TEXT_EDITS') {
      const { fileId } = command.payload.payload;
      const { pageIndex, elements } = normalizeAndValidateStudioEditRequest({
        pageIndex: command.payload.payload.pageIndex,
        elements: command.payload.payload.elements,
      });
      const sourceEntry = await deps.fs.read(fileId);
      const sourceBlob = await sourceEntry.getBlob();
      const sourceBytes = new Uint8Array(await sourceBlob.arrayBuffer());
      const { outputBytes, overflowDetected, trueReplaceApplied, trueReplaceFallbackReason, fontPaths } = await applyStudioTextEditsToPdfBytes({
        sourceBytes,
        pageIndex,
        elements,
      });
      const stableOutputBytes = new Uint8Array(outputBytes.byteLength);
      stableOutputBytes.set(outputBytes);
      const outputBlob = new Blob([stableOutputBytes.buffer], { type: 'application/pdf' });
      const outputEntry = await deps.fs.write(outputBlob);

      // Run verify pipeline if any redaction elements exist
      let redactVerify: {
        passed: boolean;
        checks: string[];
        certificateJson?: string;
      } | undefined;

      const hasRedactOps = shouldRunRedactVerify(elements);

      if (hasRedactOps) {
        try {
          const result = await verifyRedactedPdf(sourceBytes, stableOutputBytes, elements, 'studio', pageIndex);
          redactVerify = {
            passed: result.passed,
            checks: result.checks.map((c) => `${c.id}:${c.result}`),
            certificateJson: result.certificate ? JSON.stringify(result.certificate, null, 2) : undefined,
          };
        } catch {
          // Verify failure is non-blocking — don't prevent download
          redactVerify = {
            passed: false,
            checks: ['error:verify_crashed'],
          };
        }
      }

      return {
        id: command.id,
        type: 'EVENT',
        payload: {
          type: 'STUDIO_TEXT_EDITS_APPLIED',
          payload: {
            fileId,
            pageIndex,
            outputId: outputEntry.id,
            overflowDetected,
            trueReplaceApplied,
            trueReplaceFallbackReason,
            fontPaths,
            redactVerify,
          },
        },
      };
    }

    if (command.payload.type === 'DECRYPT_PDF') {
      const { fileId, password } = command.payload.payload;
      const entry = await deps.fs.read(fileId);
      const sourceBlob = await entry.getBlob();
      // qpdf is wasm: it runs here, not on the canvas thread, and the original file stays untouched.
      const decrypted = await createQpdfWasmEngine().decrypt(sourceBlob, { password });
      const output = await deps.fs.write(decrypted);
      return {
        id: command.id,
        type: 'EVENT',
        payload: { type: 'PDF_DECRYPTED', payload: { fileId, outputId: output.id } },
      };
    }

    if (command.payload.type === 'PROCESS_TOOL') {
      const { toolId, inputIds, options } = command.payload.payload;
      const definition = deps.registry.get(toolId);
      const logicModule = await definition.logicLoader();
      const output = await logicModule.run({
        inputIds,
        options,
        fs: deps.fs,
        emitProgress: (update) => {
          const progress = typeof update === 'number' ? update : update.progress;
          const detail = typeof update === 'number' ? undefined : update.detail;
          onProgress?.({
            id: command.id,
            type: 'EVENT',
            payload: { type: 'PROGRESS', payload: { progress, detail } },
          });
        },
      });
      return {
        id: command.id,
        type: 'EVENT',
        payload: { type: 'RESULT', payload: { outputIds: output.outputIds } },
      };
    }

    if (command.payload.type === 'READ_FILE') {
      const file = await deps.fs.read(command.payload.payload.fileId);
      return {
        id: command.id,
        type: 'EVENT',
        payload: { type: 'RESULT', payload: { outputIds: [file.id] } },
      };
    }

    return {
      id: command.id,
      type: 'EVENT',
      payload: { type: 'ERROR', payload: { message: 'Unknown command', code: 'UNKNOWN_COMMAND' } },
    };
  } catch (error) {
    const normalized = toProtectInputError(error);
    const typed = normalized as { code?: unknown };
    return {
      id: command.id,
      type: 'EVENT',
      payload: {
        type: 'ERROR',
        payload: {
          message: normalized.message,
          code: typeof typed.code === 'string' ? typed.code : 'WORKER_RUNTIME_ERROR',
        },
      },
    };
  }
}
