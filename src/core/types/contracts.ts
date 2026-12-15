import type { ComponentType } from 'react';

export type FeatureTier = 'basic' | 'pro';

export interface TieredNumberLimit {
  free: number;
  pro: number;
}

export interface ToolLimits {
  maxFileSize?: TieredNumberLimit;
  maxPagesPerFile?: TieredNumberLimit;
  featureTier?: FeatureTier;
}

export interface ToolRunContext {
  userId: string;
  plan: FeatureTier;
  entitlements: string[];
}

export interface ToolRunInput {
  inputIds: string[];
  options?: Record<string, unknown>;
}

export interface ToolRunResult {
  outputIds: string[];
}

export interface ToolUiModule {
  default: ComponentType<any>;
}

export type ToolProgressDetail = {
  pageIndex?: number;
  pageCount?: number;
  partialText?: string;
  completedPages?: number;
  /** VFS file id of a partial result written mid-run (survives worker crash). */
  partialOutputId?: string;
};

export type ToolProgressUpdate = {
  progress: number;
  detail?: ToolProgressDetail;
};

export type ToolProgressEmitter = (update: number | ToolProgressUpdate) => void;

export type ToolLogicFunction = (params: {
  inputIds: string[];
  options?: Record<string, unknown>;
  fs: IFileSystem;
  emitProgress?: ToolProgressEmitter;
}) => Promise<{ outputIds: string[] }>;

export interface ToolLogicModule {
  run: ToolLogicFunction;
}

export interface IToolDefinition {
  id: string;
  name: string;
  description: string;
  entitlements?: string[];
  limits?: ToolLimits;
  uiLoader: () => Promise<ToolUiModule>;
  logicLoader: () => Promise<ToolLogicModule>;
  layout?: 'default' | 'split';
  premiumVisuals?: boolean;
}

export interface IFileEntry {
  readonly id: string;
  getBlob(): Promise<Blob>;
  getText(): Promise<string>;
  getName(): string;
  getSize(): Promise<number>;
  getType(): Promise<string>;
}

export class FilePinnedError extends Error {
  code = 'FILE_PINNED';
  constructor(id: string) {
    super(`Cannot delete pinned file: ${id}`);
  }
}

export interface IFileSystem {
  write(data: Blob): Promise<IFileEntry>;
  read(id: string): Promise<IFileEntry>;
  delete(id: string): Promise<void>;
  pin(id: string): Promise<void>;
  unpin(id: string): Promise<void>;
}

export interface IFileMetadataService {
  getPageCount(fileId: string): Promise<number>;
}

export interface WorkerPdfTextLayerSpan {
  id: string;
  text: string;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio: number;
  fontSizeRatio: number;
  fontName?: string;
  fontFamilyHint?: string;
  pageHeightPt?: number;
  ascentRatio?: number;
  descentRatio?: number;
  transform?: number[];
  /**
   * Real PostScript name from the content stream. pdf.js reports a generic family and an internal
   * font id, so without this the editor seeds every clicked line as regular Helvetica. Absent when
   * the font is anonymous (Type3) — treat that as "unknown", not as "regular".
   */
  sourceFontName?: string;
  sourceFontFamily?: WorkerStudioFontFamilyId;
  sourceFontWeight?: 'normal' | 'bold';
  sourceFontStyle?: 'normal' | 'italic';
  /** Non-stroking fill colour of the run, as `#rrggbb`. */
  color?: string;
}

/** Font program embedded in the PDF, used to render the editing overlay with the real face. */
export interface WorkerEmbeddedPreviewFont {
  /** PostScript base name without the subset prefix, matching WorkerPdfTextLayerSpan.sourceFontName. */
  name: string;
  mimetype: string;
  dataBase64: string;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
}

export interface WorkerPdfImageCandidate {
  id: string;
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio: number;
  pixelWidth: number;
  pixelHeight: number;
  source: 'xobject' | 'inline';
}

export type WorkerStudioFontFamilyId =
  | 'sora'
  | 'times'
  | 'mono'
  | 'roboto'
  | 'noto'
  | 'noto-arabic'
  | 'noto-cjk'
  | 'noto-devanagari';
export type WorkerStudioTextAlign = 'left' | 'center' | 'right';

export interface WorkerStudioTextEditElement {
  id: string;
  type: 'text';
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  fontSize: number;
  fontFamily: WorkerStudioFontFamilyId;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
  textAlign: WorkerStudioTextAlign;
  lineHeight?: number;
  letterSpacing?: number;
  opacity: number;
  ascent?: number;
  ascentRatio?: number;
  descentRatio?: number;
  sourceFontName?: string;
  sourceFontFamilyHint?: string;
  sourceFontSizeRatio?: number;
  /** Page-top ratio of alphabetic baseline (for overlay text snapped to PDF guides). */
  baselineRatio?: number;
  /**
   * True when the colour was picked in the UI. Source runs keep their own colour otherwise, because
   * the editor's default swatch is black and repainting untouched headings black would be a surprise.
   */
  colorUserSet?: boolean;
  /**
   * True when the run being edited has no identifiable font in the file (anonymous Type3 glyphs):
   * the editor then draws a substitute and the panel says so instead of implying a match.
   */
  sourceFontUnresolved?: boolean;
  originalRect?: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
}

export interface WorkerStudioStrokeEditElement {
  id: string;
  type: 'stroke';
  points: number[];
  paths?: number[][];
  color: string;
  width: number;
  opacity: number;
}

export interface WorkerStudioRectEditElement {
  id: string;
  type: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
}

export interface WorkerStudioImageEditElement {
  id: string;
  type: 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  opacity: number;
  dataUrl: string;
}

export interface WorkerStudioFormFieldEditElement {
  id: string;
  type: 'form-field';
  formType: 'text' | 'multiline' | 'checkbox' | 'radio' | 'dropdown';
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  defaultValue: string;
  options?: string[];
  required: boolean;
  fontSize: number;
  opacity: number;
}

export interface WorkerStudioWatermarkEditElement {
  id: string;
  type: 'watermark';
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  fontSize: number;
  fontFamily: WorkerStudioFontFamilyId;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
  opacity: number;
  rotation: number;
  repeatEnabled: boolean;
  repeatCols: number;
  repeatRows: number;
  repeatGapX: number;
  repeatGapY: number;
}

export type WorkerStudioEditElement =
  | WorkerStudioTextEditElement
  | WorkerStudioStrokeEditElement
  | WorkerStudioRectEditElement
  | WorkerStudioImageEditElement
  | WorkerStudioFormFieldEditElement
  | WorkerStudioWatermarkEditElement;

export type WorkerCommandPayload =
  | { type: 'PROCESS_TOOL'; payload: { toolId: string; inputIds: string[]; options?: Record<string, unknown> } }
  | { type: 'GET_PDF_PAGE_COUNT'; payload: { fileId: string; bytes?: Uint8Array; mimeType?: string } }
  | { type: 'GET_PDF_TEXT_LAYER'; payload: { fileId: string; pageNumber: number; bytes?: Uint8Array } }
  | { type: 'GET_PDF_IMAGE_CANDIDATES'; payload: { fileId: string; pageNumber: number; bytes?: Uint8Array } }
  | { type: 'APPLY_STUDIO_TEXT_EDITS'; payload: { fileId: string; pageIndex: number; elements: WorkerStudioEditElement[] } }
  // Opening a locked document: qpdf runs in the worker, so the wasm engine never blocks the canvas.
  | { type: 'DECRYPT_PDF'; payload: { fileId: string; password: string } }
  | { type: 'READ_FILE'; payload: { fileId: string } };

export interface IWorkerCommand {
  id: string;
  type: 'COMMAND';
  payload: WorkerCommandPayload;
}

export type WorkerEventPayload =
  | { type: 'PROGRESS'; payload: { progress: number; detail?: ToolProgressDetail } }
  | { type: 'DIAGNOSTIC'; payload: { channel: 'PAGE_COUNT'; stage: string; fileId?: string; durationMs?: number; note?: string } }
  | { type: 'RESULT'; payload: { outputIds: string[] } }
  | { type: 'PAGE_COUNT_RESULT'; payload: { fileId: string; pageCount: number } }
  | {
      type: 'TEXT_LAYER_RESULT';
      payload: {
        fileId: string;
        pageNumber: number;
        spans: WorkerPdfTextLayerSpan[];
        width: number;
        height: number;
        pageCount: number;
        fonts?: WorkerEmbeddedPreviewFont[];
      };
    }
  | { type: 'IMAGE_CANDIDATES_RESULT'; payload: { fileId: string; pageNumber: number; candidates: WorkerPdfImageCandidate[] } }
  | {
    type: 'STUDIO_TEXT_EDITS_APPLIED';
    payload: {
      fileId: string;
      pageIndex: number;
      outputId: string;
      overflowDetected: boolean;
      trueReplaceApplied: boolean;
      trueReplaceFallbackReason?: string;
      fontPaths?: StudioFontPathCounts;
      redactVerify?: {
        passed: boolean;
        checks: string[];
        certificateJson?: string;
      };
    };
  }
  | { type: 'PDF_DECRYPTED'; payload: { fileId: string; outputId: string } }
  | { type: 'ERROR'; payload: { message: string; code?: string } };

export interface IWorkerEvent {
  id: string;
  type: 'EVENT';
  payload: WorkerEventPayload;
}

export type ToolAccessDeniedReason = 'ENTITLEMENT_REQUIRED' | 'LIMIT_EXCEEDED';

export type RunnerExecuteResult =
  | { type: 'TOOL_ACCESS_DENIED'; reason: ToolAccessDeniedReason; details?: string }
  | { type: 'TOOL_RESULT'; outputIds: string[] }
  | { type: 'TOOL_ERROR'; message: string; code?: string };

export type RunnerProgressEvent = {
  type: 'TOOL_PROGRESS';
  progress: number;
  detail?: ToolProgressDetail;
};

/**
 * Where the glyphs of an applied text edit actually came from, counted per drawn run. The point is
 * to know whether the document's own typeface survived the edit: `patchedLiteral`/`patchedCodes`
 * rewrite the run in its own font in place, `metricTwin` draws a metrically identical stand-in,
 * `substituted` falls back to Roboto/Noto/standard-14 — and those are visible changes.
 */
export interface StudioFontPathCounts {
  patchedLiteral: number;
  patchedCodes: number;
  metricTwin: number;
  substituted: number;
  transliterated: number;
  rasterized: number;
}

export type RunnerTelemetryEvent =
  | { type: 'TOOL_RUN_STARTED', runId: string; toolId: string; inputCount: number; totalInputSize?: number }
  | { type: 'TOOL_RUN_PROGRESS'; runId: string; toolId: string; progress: number }
  | { type: 'TOOL_RUN_DENIED'; runId: string; toolId: string; reason: 'ENTITLEMENT_REQUIRED' | 'LIMIT_EXCEEDED' }
  | { type: 'TOOL_RUN_RESULT', runId: string; toolId: string; durationMs: number; outputCount: number; totalInputSize?: number }
  | { type: 'TOOL_RUN_ERROR'; runId: string; toolId: string; durationMs: number; code?: string; message: string }
  | { type: 'ACCESS_CHECK_STAGE'; runId: string; toolId: string; stage: string; fileId?: string; durationMs?: number }
  | { type: 'PAGE_COUNT_WORKER_STAGE'; runId: string; toolId: string; fileId: string; stage: string; durationMs?: number; note?: string }
  | { type: 'PAGE_COUNT_CHECK_RESULT'; runId: string; toolId: string; fileId: string; pageCount: number; durationMs: number }
  | { type: 'PAGE_COUNT_CHECK_ERROR'; runId: string; toolId: string; fileId: string; code?: string; message: string; durationMs: number }
  | { type: 'UI_TOAST_SHOWN'; runId: string; toolId: string; message: string; level: 'info' | 'error' }
  | { type: 'UI_UPSELL_SHOWN'; runId: string; toolId: string; reason: string }
  | { type: 'UI_TOAST_DEDUPED'; runId: string; toolId: string; key: string; suppressedCount: number }
  | { type: 'UI_UPSELL_CTA_CLICKED'; runId: string; toolId: string; destination: string }
  | {
    type: 'MCP_INSTALL_INTENT';
    runId: string;
    toolId: string;
    surface: 'studio';
    action: 'copy_command' | 'copy_prompt' | 'open_docs';
    command?: 'claude_mcp_add' | 'npx';
  }
  | { type: 'UI_PREVIEW_RENDERED'; runId: string; toolId: string; fileId: string; durationMs: number; pageCount?: number }
  | { type: 'UI_PREVIEW_ERROR'; runId: string; toolId: string; fileId: string; message: string }
  | { type: 'STUDIO_EDIT_GUARDRAIL'; runId: string; toolId: string; fileId: string; pageIndex: number; code?: string; message: string }
  | {
    type: 'STUDIO_EDIT_SAVE_ACTION';
    runId: string;
    toolId: string;
    action: 'apply' | 'undo' | 'redo';
    scope: 'single' | 'selection';
    pagesTotal: number;
    pagesSucceeded: number;
    pagesFailed: number;
    overflowCount?: number;
    message?: string;
  }
  | { type: 'STUDIO_EDIT_TOOL_SELECTED'; runId: string; toolId: string; tool: string; method: 'ui' | 'shortcut' }
  | { type: 'STUDIO_EDIT_ZOOM_CHANGED'; runId: string; toolId: string; source: 'wheel' | 'button' | 'preset'; preset?: 'fitPage' | 'fitWidth' | '100'; scaleLevel: number }
  | { type: 'STUDIO_EDIT_FLOATING_MENU_ACTION'; runId: string; toolId: string; action: 'duplicate' | 'delete' | 'update'; changeType?: string }
  // Text editing itself carries no text: only the shape of the change (see studio-text-edit-metrics).
  | {
    type: 'STUDIO_TEXT_EDIT_STARTED';
    runId: string;
    toolId: string;
    fileId: string;
    pageIndex: number;
    mode: 'existing-line' | 'new-box';
  }
  | {
    type: 'STUDIO_TEXT_EDIT_COMMITTED';
    runId: string;
    toolId: string;
    fileId: string;
    pageIndex: number;
    mode: 'existing-line' | 'new-box';
    changed: boolean;
    charsBefore: number;
    charsAfter: number;
    charsDelta: number;
    lines: number;
    multiline: boolean;
  }
  // Emitted once per saved page, from the apply result — the commit above happens in the editor,
  // before the PDF exists, so it cannot know which face the glyphs ended up in.
  | {
    type: 'STUDIO_TEXT_EDIT_FONT_PATH';
    runId: string;
    toolId: string;
    fileId: string;
    pageIndex: number;
    paths: StudioFontPathCounts;
  }
  | { type: 'APP_SESSION_ATTRIBUTED'; flowId: string; entryUrl: string; entryPath: string; referrer: string; referringDomain: string; utmSource?: string; utmMedium?: string; utmCampaign?: string }
  // `pageCount` is the size of what the user brought, which decides whether the page-level tools are even
  // relevant; `workspaceDocumentCount` is how many documents were open right after the upload, the only
  // direct signal that the multi-document canvas is in play. Both stay optional: the wizard surface
  // imports files without rendering pages, so it genuinely does not know.
  | {
    type: 'APP_FILE_UPLOADED';
    flowId: string;
    toolId: string;
    fileCount: number;
    mimeCategory: string;
    totalBytes: number;
    source: 'wizard' | 'studio';
    pageCount?: number;
    workspaceDocumentCount?: number;
  }
  | { type: 'TOOL_RUN_ABANDONED'; flowId: string; runId?: string; toolId: string; reason: 'pagehide' | 'visibility_hidden' | 'navigation' | 'cancel' }
  // One download exit point, one event: every path that hands a file to the user reports here, including
  // the attempts the daily quota refused, so `succeeded / attempted` is computable per surface.
  | {
    type: 'OUTPUT_DOWNLOADED';
    flowId: string;
    runId?: string;
    toolId: string;
    surface: 'wizard' | 'studio';
    /** Which exit point handed the file over. The offer and the funnel are read per exit point, so a new
     *  download path must name itself instead of inheriting another point's numbers. */
    exit: 'studio_top_nav' | 'convert_panel' | 'auto_toc' | 'wizard';
    outcome: 'success' | 'failure' | 'denied';
    /** The quota unit: one file the user receives. `requested` is what the caller asked for, `outputCount` what was handed over. */
    outputCount?: number;
    requested?: number;
    errorCode?: string;
    /** Why the quota refused the attempt; present only on the `denied` outcome. */
    reason?: 'daily_download_limit';
    remaining?: number;
    /** Size of the document that left the app, when the exit point knows it: multi-page work and
     *  single-page work are different products, and until now the funnel could not tell them apart. */
    documentPageCount?: number;
    /** Documents open in the workspace at that moment; the canvas only pays off above one. */
    workspaceDocumentCount?: number;
  }
  | { type: 'SHARED_FILE_SAVED'; flowId: string; toolId: string; surface: 'share_receive' }
  | { type: 'STUDIO_EMPTY_STATE_CTA'; runId: string; action: 'upload' }
  | { type: 'STUDIO_MERGE_COMPLETED'; runId: string; sourceDocId: string; targetDocId: string; pageCount: number; method: 'button' | 'drag' }
  | { type: 'STUDIO_SPLIT_COMPLETED'; runId: string; sourceDocId: string; newDocId: string; pageCount: number; method: 'button' }
  | { type: 'STUDIO_DELETE_PAGES'; runId: string; pageCount: number; workspaceCount: number; method: 'button' | 'keyboard' }
  | { type: 'REDACT_VERIFY_RUN'; runId: string; toolId: string; passed: boolean; checkCount: number; failCount: number }
  | { type: 'REDACT_VERIFY_FAIL'; runId: string; toolId: string; checkId: string; message: string }
  // The redaction certificate leaves the app like any other file, so it reports through OUTPUT_DOWNLOADED
  // (`surface: 'studio'`, toolId `studio.edit.redact`) instead of having its own one-off event.
