import type { PlatformRuntime } from '../../../app/platform/create-platform';
import type { IWorkerCommand, ToolRunResult } from '../../../core/public/contracts';
import type { PrivacyAuditReport } from '../../../services/pdf/privacy-audit/audit';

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
