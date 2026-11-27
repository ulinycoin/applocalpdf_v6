import type { PlatformRuntime } from '../../../app/platform/create-platform';
import type { IWorkerCommand, ToolRunResult } from '../../../core/public/contracts';
import type { PrivacyAuditReport } from '../../../services/pdf/privacy-audit/audit';
import type { PrivacyFindingKind } from '../../../services/pdf/privacy-audit/detectors';

export type SanitizedPrivacyReport = PrivacyAuditReport & {
  sanitized: {
    removedRects: number;
    touchedPages: number[];
    structure: PrivacyAuditReport['structure'];
    widenedLines: boolean;
    residual: number;
  };
  /** JSON string of the localpdf-certificate/v1 object; present only when all checks passed. Pro-only download. */
  certificateJson?: string;
};

export async function requestPrivacyAudit(
  runtime: PlatformRuntime,
  fileId: string,
  signal?: AbortSignal,
): Promise<PrivacyAuditReport> {
  const command: IWorkerCommand = {
    id: crypto.randomUUID(),
    type: 'COMMAND',
    payload: {
      type: 'PROCESS_TOOL',
      payload: {
        toolId: 'privacy-audit',
        inputIds: [fileId],
      },
    },
  };

  const finalEvent = await runtime.workerOrchestrator.dispatch(command, undefined, signal);

  if (finalEvent.payload.type === 'RESULT') {
    const result = finalEvent.payload.payload as ToolRunResult;
    if (result.outputIds.length === 0) {
      throw new Error('No audit report returned');
    }
    const entry = await runtime.vfs.read(result.outputIds[0]!);
    const text = await entry.getText();
    await runtime.vfs.delete(result.outputIds[0]!);
    return JSON.parse(text) as PrivacyAuditReport;
  }

  if (finalEvent.payload.type === 'ERROR') {
    throw new Error(finalEvent.payload.payload.message || 'Privacy check failed');
  }

  throw new Error('Unexpected worker response');
}

/**
 * Returns the cleaned PDF file id and its report. The PDF stays in the VFS on purpose: the caller
 * hands it to the canvas, so the download keeps going through the normal Studio export and quota.
 */
export async function requestPrivacySanitize(
  runtime: PlatformRuntime,
  fileId: string,
  kinds: readonly PrivacyFindingKind[] | undefined,
  signal?: AbortSignal,
): Promise<{ pdfFileId: string; report: SanitizedPrivacyReport }> {
  const command: IWorkerCommand = {
    id: crypto.randomUUID(),
    type: 'COMMAND',
    payload: {
      type: 'PROCESS_TOOL',
      payload: {
        toolId: 'privacy-audit',
        inputIds: [fileId],
        options: { sanitize: true, ...(kinds && kinds.length > 0 ? { kinds: [...kinds] } : {}) },
      },
    },
  };

  const finalEvent = await runtime.workerOrchestrator.dispatch(command, undefined, signal);

  if (finalEvent.payload.type === 'RESULT') {
    const result = finalEvent.payload.payload as ToolRunResult;
    const [pdfFileId, reportFileId] = result.outputIds;
    if (!pdfFileId || !reportFileId) {
      throw new Error('The cleaned file and its report were not both returned');
    }
    const entry = await runtime.vfs.read(reportFileId);
    const text = await entry.getText();
    await runtime.vfs.delete(reportFileId);
    return { pdfFileId, report: JSON.parse(text) as SanitizedPrivacyReport };
  }

  if (finalEvent.payload.type === 'ERROR') {
    throw new Error(finalEvent.payload.payload.message || 'Cleaning failed');
  }

  throw new Error('Unexpected worker response');
}
