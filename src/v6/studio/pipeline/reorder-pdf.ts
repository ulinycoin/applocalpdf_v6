import { PDFDocument, degrees, type PDFPage } from 'pdf-lib';
import type { IPipelineRecipe } from './types';

export interface PipelineInputFile {
    id: string;
    buffer: Uint8Array;
}

/**
 * Builds the reordered/merged output PDF from the recipe sequence.
 *
 * Pages are copied from each source document in ONE `copyPages` batch: that call shares a single
 * PDFObjectCopier, so resources referenced by many pages (a background image on every page, a
 * shared font) are cloned once. Calling `copyPages` once per page gives each page a fresh copier
 * and duplicates every shared object — a 20 MB 71-page document grew to 286 MB that way.
 */
export async function buildReorderedPdfBytes(
    recipe: IPipelineRecipe,
    files: PipelineInputFile[],
): Promise<Uint8Array> {
    const outputDoc = await PDFDocument.create();
    const sourceDocs = new Map<string, PDFDocument>();

    for (const file of files) {
        const doc = await PDFDocument.load(file.buffer, { ignoreEncryption: true });
        sourceDocs.set(file.id, doc);
    }

    const reorderOp = recipe.operations.find((op) => op.type === 'reorder');
    if (reorderOp) {
        const items = reorderOp.sequence.filter((item) => sourceDocs.has(item.sourceFileId));
        const positionsBySource = new Map<string, number[]>();
        items.forEach((item, position) => {
            const positions = positionsBySource.get(item.sourceFileId);
            if (positions) {
                positions.push(position);
            } else {
                positionsBySource.set(item.sourceFileId, [position]);
            }
        });

        const copiedByPosition: Array<PDFPage | undefined> = new Array(items.length);
        for (const [sourceId, positions] of positionsBySource) {
            const srcDoc = sourceDocs.get(sourceId)!;
            const indices = positions.map((position) => items[position]!.pageIndex);
            const copiedPages = await outputDoc.copyPages(srcDoc, indices);
            positions.forEach((position, index) => {
                copiedByPosition[position] = copiedPages[index];
            });
        }

        items.forEach((item, position) => {
            const copiedPage = copiedByPosition[position];
            if (!copiedPage) {
                return;
            }
            const rotation = item.rotation ?? 0;
            if (rotation !== 0) {
                copiedPage.setRotation(degrees(rotation));
            }
            outputDoc.addPage(copiedPage);
        });
    }

    return await outputDoc.save();
}
