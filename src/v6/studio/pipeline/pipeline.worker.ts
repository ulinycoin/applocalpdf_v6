import type { IPipelineRecipe } from './types';
import { buildReorderedPdfBytes, type PipelineInputFile } from './reorder-pdf';

interface PipelineWorkerRequest {
    recipe: IPipelineRecipe;
    files: PipelineInputFile[];
}

type PipelineWorkerResponse =
    | { type: 'SUCCESS'; buffer: Uint8Array; fileName: string }
    | { type: 'ERROR'; error: string };

type WorkerScope = {
    onmessage: ((event: MessageEvent<PipelineWorkerRequest>) => void | Promise<void>) | null;
    postMessage: (message: PipelineWorkerResponse, transfer?: Transferable[]) => void;
};

const workerScope = self as unknown as WorkerScope;

workerScope.onmessage = async (e: MessageEvent<PipelineWorkerRequest>) => {
    const { recipe, files } = e.data;

    try {
        const pdfBytes = await buildReorderedPdfBytes(recipe, files);

        const successMessage: PipelineWorkerResponse = {
            type: 'SUCCESS',
            buffer: pdfBytes,
            fileName: recipe.outputName
        };
        workerScope.postMessage(successMessage, [pdfBytes.buffer as ArrayBuffer]);

    } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Pipeline execution failed';
        const failureMessage: PipelineWorkerResponse = { type: 'ERROR', error: errorMessage };
        workerScope.postMessage(failureMessage);
    }
};
