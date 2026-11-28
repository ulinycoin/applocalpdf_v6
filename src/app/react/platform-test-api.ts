import type { PlatformRuntime } from '../platform/create-platform';
import type { WorkerPdfTextLayerSpan } from '../../core/public/contracts';

/**
 * Playwright test hooks (`__LOCALPDF_V6_TEST_API`). Installed only in dev or
 * when the page is opened by e2e; returns a cleanup for the effect that owns it.
 */
export function installPlatformTestApi(runtime: PlatformRuntime): (() => void) | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  const isDevOrTest = import.meta.env.DEV || Boolean((window as any).__PLAYWRIGHT_TEST__);
  if (!isDevOrTest) {
    return undefined;
  }

  const workerOrchestrator = runtime.workerOrchestrator as {
    dispatch: (command: any, onEvent?: (event: any) => void, signal?: AbortSignal) => Promise<any>;
    terminateForTest?: () => void;
  };
  const originalDispatch = workerOrchestrator.dispatch.bind(workerOrchestrator);
  let pageCountDelayMs = 0;
  let crashNextProcessToolRun = false;
  let crashNextPageCountRun = false;

  const delayedDispatch: typeof originalDispatch = async (command, onEvent, signal) => {
    if (crashNextPageCountRun && command?.payload?.type === 'GET_PDF_PAGE_COUNT') {
      crashNextPageCountRun = false;
      workerOrchestrator.terminateForTest?.();
      return {
        id: command.id,
        type: 'EVENT',
        payload: {
          type: 'ERROR',
          payload: { message: 'Injected page-count crash (e2e)', code: 'WORKER_CRASH' },
        },
      };
    }
    if (crashNextProcessToolRun && command?.payload?.type === 'PROCESS_TOOL') {
      crashNextProcessToolRun = false;
      workerOrchestrator.terminateForTest?.();
      return {
        id: command.id,
        type: 'EVENT',
        payload: {
          type: 'ERROR',
          payload: { message: 'Injected worker crash (e2e)', code: 'WORKER_CRASH' },
        },
      };
    }
    if (pageCountDelayMs > 0 && command?.payload?.type === 'GET_PDF_PAGE_COUNT') {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, pageCountDelayMs);
      });
    }
    return originalDispatch(command, onEvent, signal);
  };
  workerOrchestrator.dispatch = delayedDispatch;

  (window as any).__LOCALPDF_V6_TEST_API = {
    trackTelemetry: (event: unknown) => runtime.telemetry.track(event as any),
    getTelemetrySnapshot: () => runtime.telemetry.snapshot(),
    clearTelemetry: () => runtime.telemetry.clear(),
    setPageCountDelayMs: (ms: number) => {
      pageCountDelayMs = Math.max(0, Math.floor(ms));
    },
    setPageCountTimeoutMs: (ms: number) => {
      const timeout = Math.max(1, Math.floor(ms));
      (runtime.runner as any).pageCountTimeoutMs = timeout;
      (runtime.runner as any).firstPageCountTimeoutMs = timeout;
    },
    setPageCountFallbackMode: (mode: 'off' | 'limited' | 'on') => {
      (runtime.runner as any).pageCountFallbackMode = mode;
    },
    injectProcessToolCrashOnce: () => {
      crashNextProcessToolRun = true;
    },
    injectPageCountCrashOnce: () => {
      crashNextPageCountRun = true;
    },
    resetWorkerTestHooks: () => {
      pageCountDelayMs = 0;
      crashNextProcessToolRun = false;
      crashNextPageCountRun = false;
      (runtime.runner as any).pageCountTimeoutMs = 5_000;
      (runtime.runner as any).firstPageCountTimeoutMs = 10_000;
      (runtime.runner as any).pageCountFallbackMode = 'limited';
    },
    extractPdfText: async (fileId: string) => {
      try {
        const command = {
          id: crypto.randomUUID(),
          type: 'COMMAND',
          payload: {
            type: 'GET_PDF_TEXT_LAYER',
            payload: { fileId, pageNumber: 1 },
          },
        };
        const finalEvent = await workerOrchestrator.dispatch(command);
        if (finalEvent?.payload?.type !== 'TEXT_LAYER_RESULT') {
          return '';
        }
        const spans = finalEvent.payload.payload.spans as WorkerPdfTextLayerSpan[];
        const fromLayer = spans.map((span) => span.text).join(' ').replace(/\s+/gu, ' ').trim();
        return fromLayer;
      } catch {
        return '';
      }
    },
    readFileBase64: async (fileId: string) => {
      const entry = await runtime.vfs.read(fileId);
      const blob = await entry.getBlob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        const slice = bytes.subarray(i, i + chunkSize);
        binary += String.fromCharCode(...slice);
      }
      return btoa(binary);
    },
  };

  return () => {
    workerOrchestrator.dispatch = originalDispatch;
    delete (window as any).__LOCALPDF_V6_TEST_API;
  };
}
