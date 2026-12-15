import type { CanvasToolId } from './canvas-tools';

/**
 * Which Studio tool each marketing feature page arms. Every page lands in the canvas — that is
 * where the tools live — and the tool opens as soon as a document is loaded. `null` means the
 * canvas itself is the tool: merge and split are canvas actions (PAGES section of the rail) and
 * convert is a rail section, so there is nothing to pre-select.
 */
export const FEATURE_PAGE_CANVAS_TOOLS = {
  'edit-pdf': 'text',
  'merge-pdf': null,
  'ocr-pdf': 'ocr-pdf',
  'compress-pdf': 'compress-pdf',
  // Exact-size landing pages open the same Compress panel, with the target preset armed.
  'compress-pdf-to-200-kb': 'compress-pdf',
  'compress-pdf-to-500-kb': 'compress-pdf',
  'compress-pdf-to-1-mb': 'compress-pdf',
  'split-pdf': null,
  'sign-pdf': 'sign',
  'convert-pdf': null,
  'auto-toc-pdf': 'auto-toc',
  'protect-pdf': 'protect',
  'redact-pdf': 'whiteout',
  // Not a canvas tool: the page opens the Privacy Check rail panel, which now also reports text
  // that still copies from under a cover. `appTool` carries that id to the Studio deep link.
  'check-redacted-pdf': null,
} as const satisfies Record<string, CanvasToolId | null>;

export type FeaturePageSlug = keyof typeof FEATURE_PAGE_CANVAS_TOOLS;

export function featurePageCanvasTool(slug: FeaturePageSlug): CanvasToolId | null {
  return FEATURE_PAGE_CANVAS_TOOLS[slug];
}
