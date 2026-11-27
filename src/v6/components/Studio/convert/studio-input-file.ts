import type { PlatformRuntime } from '../../../../app/platform/create-platform';
import { PipelineRunner } from '../../../studio/pipeline/PipelineRunner';
import type { IPipelineRecipe } from '../../../studio/pipeline/types';
import { useStudioStore } from '../studio-store';

/**
 * The tools that run on "the document on screen" get one flat PDF: the canvas order is applied by a
 * reorder pipeline, so rotated, reordered and multi-source documents are audited as the user sees them.
 */
export async function resolveStudioInputFileId(
  runtime: PlatformRuntime,
  inputFileId: string,
  fileName: string,
): Promise<string> {
  const activeDocumentId = useStudioStore.getState().activeDocumentId;
  const documents = useStudioStore.getState().documents;
  const activeDoc = documents.find((doc) => doc.id === activeDocumentId);

  if (!activeDoc || activeDoc.pages.length === 0) {
    return inputFileId;
  }

  const sequence = activeDoc.pages.map((page) => ({
    sourceFileId: page.fileId,
    pageIndex: page.pageIndex,
    rotation: page.rotation,
  }));
  const recipe: IPipelineRecipe = {
    inputs: Array.from(new Set(sequence.map((item) => item.sourceFileId))),
    operations: [{ type: 'reorder', sequence }],
    outputName: 'studio-input.pdf',
  };
  const runner = new PipelineRunner(runtime.vfs);
  const pipelineResult = await runner.execute(recipe);
  const payload = new Uint8Array(pipelineResult.buffer.byteLength);
  payload.set(pipelineResult.buffer);
  const blob = new Blob([payload], { type: 'application/pdf' });
  const entry = await runtime.vfs.write(new File([blob], fileName || pipelineResult.fileName, { type: 'application/pdf' }));
  return entry.id;
}
