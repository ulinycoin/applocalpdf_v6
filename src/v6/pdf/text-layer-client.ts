import { IWorkerCommand } from '../../core/public/contracts';
import type { WorkerEmbeddedPreviewFont } from '../../core/types/contracts';
import { TextLayerSpan } from '../components/Studio/editor-types';

export async function requestTextLayerSpans(
    runtime: any,
    fileId: string,
    pageNumber: number,
    signal?: AbortSignal,
): Promise<{ spans: TextLayerSpan[]; fonts: WorkerEmbeddedPreviewFont[] }> {
    const command: IWorkerCommand = {
        id: crypto.randomUUID(),
        type: 'COMMAND',
        payload: {
            type: 'GET_PDF_TEXT_LAYER',
            payload: { fileId, pageNumber },
        },
    };
    const finalEvent = await runtime.workerOrchestrator.dispatch(command, undefined, signal);
    if (finalEvent.payload.type === 'TEXT_LAYER_RESULT') {
        return {
            spans: finalEvent.payload.payload.spans,
            fonts: finalEvent.payload.payload.fonts ?? [],
        };
    }
    if (finalEvent.payload.type === 'ERROR') {
        const error = new Error(finalEvent.payload.payload.message) as Error & { code?: string };
        error.code = finalEvent.payload.payload.code;
        throw error;
    }
    throw new Error('Unexpected worker response for text layer request');
}
