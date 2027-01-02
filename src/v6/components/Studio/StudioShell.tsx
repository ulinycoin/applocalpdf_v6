import { useState, useRef, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { isVfsQuotaExceededError } from '../../../app/platform/error-utils';
import { createPortal } from 'react-dom';
import { Stage, Layer, Rect } from 'react-konva';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePlatform } from '../../../app/react/platform-context';
import { useStudioStore, PageItem, StudioDocument as IStudioDocument, StudioState, StudioEditToolId } from './studio-store';
import { StudioDocument } from './StudioDocument';
import { DetachedPageObject } from './DetachedPageObject';
import { StudioToolRail, StudioToolSheet } from './StudioToolRail';
import type { StudioConvertToolId } from './convert/use-studio-convert-controller';
import { parseCompressTargetKb } from './convert/compress-target';
import { ThumbnailService } from '../../studio/thumbnail/thumbnail-service';
import { pauseTileRendering, resumeTileRendering } from '../../studio/thumbnail/page-tile-cache';
import { StudioTimeline } from './branching/StudioTimeline';
import type { StudioReturnContext, StudioToolRouteState } from '../../studio/navigation/studio-tool-context';
import { getPdfJs, getPdfLib } from '../../services/pdf/pdf-loader';
import { PASSWORD_PROTECTED_MESSAGE, importFailureMessage, isPasswordProtectedPdfError, workspaceQuotaRefusal } from '../../studio/import/import-guards';
import { useProtectedPdfPrompt } from '../../studio/import/use-protected-pdf-prompt';
import { decryptPdfInWorker } from '../../studio/import/decrypt-in-worker';
import { StudioDialog } from './StudioDialog';
import { PaywallModal } from '../../../app/react/PaywallModal';
import { useHistoryStore } from './store/history-store';
import { getOrCreateFlowId } from '../../../app/platform/browser-context';
import { LinearIcon } from '../icons/linear-icon';
import { mergePagesIntoWorkspace, splitPagesToNewWorkspace, deletePages as deletePagesOp } from './studio-page-ops';
import { pageGridColumns, pageRectInDocument, rectFromPoints, rectanglesIntersect } from './page-layout';
import { CANVAS_EDIT_TOOL_IDS, isCanvasTool } from '../../../../shared/canvas-tools';

const StudioEditWorkspace = lazy(async () => {
    const m = await import('./StudioEditWorkspace');
    return { default: m.StudioEditWorkspace };
});

const StudioConvertWorkspace = lazy(async () => {
    const m = await import('./convert/StudioConvertWorkspace');
    return { default: m.StudioConvertWorkspace };
});

const AutoTocStudioPanelLazy = lazy(async () => {
    const m = await import('./convert/AutoTocStudioPanel');
    return { default: m.AutoTocStudioPanel };
});

const PdfInfoStudioPanelLazy = lazy(async () => {
    const m = await import('./convert/PdfInfoStudioPanel');
    return { default: m.PdfInfoStudioPanel };
});

const StudioPrivacyAuditPanelLazy = lazy(async () => {
    const m = await import('./convert/StudioPrivacyAuditPanel');
    return { default: m.StudioPrivacyAuditPanel };
});

const StudioAgentPanelLazy = lazy(async () => {
    const m = await import('./convert/StudioAgentPanel');
    return { default: m.StudioAgentPanel };
});

export interface StudioShellProps {
    onFilesDropped?: (files: File[]) => void;
}

const STUDIO_TOOL_RAIL_WIDTH = 52;
/**
 * Must stay in sync with the `@media (max-width: 760px)` block in styles.css:
 * below it the rail is replaced by the tools sheet, so the canvas owns the
 * full window width and pages are laid out one per row.
 */
const STUDIO_MOBILE_BREAKPOINT = 760;
const STUDIO_MOBILE_GRID_COLUMNS = 1;
const STUDIO_MOBILE_SIDE_PADDING = 10;

const CARD_WIDTH = 200;
const CARD_HEIGHT = 280;
const CARD_GAP = 20;
/** Pages appended to the canvas per store write while a file is imported. */
const PAGE_COMMIT_BATCH_SIZE = 8;
const DOC_WRAP_PADDING_X = 80;
const DOC_WRAP_PADDING_Y = 80;
const DOC_WRAP_GAP_X = 48;
const DOC_WRAP_GAP_Y = 56;
const DOC_BLOCK_HEIGHT = CARD_HEIGHT + CARD_GAP + 40;
/** Remembers that the merge tip was dismissed; it is a one-time lesson, not a permanent banner. */
const STUDIO_MERGE_TIP_KEY = 'localpdf_studio_merge_tip_seen';
const ZOOM_MIN = 0.35;
const ZOOM_MAX = 6;
const ZOOM_STEP = 1.2;

const CANVAS_EDIT_TOOLS: StudioEditToolId[] = [...CANVAS_EDIT_TOOL_IDS];

interface NewDocumentDraft {
    id: string;
    name: string;
    pages: PageItem[];
    isModified: boolean;
    /** Declared page count when the pages themselves are not built yet (streaming import). */
    pageCount?: number;
}

function toProtectedName(name: string): string {
    const trimmed = name.trim();
    const lower = trimmed.toLowerCase();
    if (lower.endsWith('(protected)') || lower.endsWith('(protected).pdf')) {
        return trimmed;
    }
    if (lower.endsWith('.pdf')) {
        return `${trimmed.slice(0, -4)} (protected).pdf`;
    }
    return `${trimmed} (protected)`;
}

function isPdfPasswordError(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
        return false;
    }
    const maybe = error as {
        name?: unknown;
        code?: unknown;
        message?: unknown;
    };
    const name = typeof maybe.name === 'string' ? maybe.name.toLowerCase() : '';
    const code = typeof maybe.code === 'number' ? maybe.code : null;
    const message = typeof maybe.message === 'string' ? maybe.message.toLowerCase() : '';
    return (
        name.includes('passwordexception')
        || message.includes('passwordexception')
        || message.includes('encrypted')
        || code === 1
        || code === 2
    );
}

function clampScale(scale: number): number {
    return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, scale));
}

async function normalizeImageFileForPdf(file: File): Promise<File> {
    if (!file.type.startsWith('image/')) {
        return file;
    }

    const preferredMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';

    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
        return file;
    }

    try {
        const bitmap = await createImageBitmap(file);
        try {
            const canvas = document.createElement('canvas');
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                return file;
            }
            ctx.drawImage(bitmap, 0, 0);
            const normalizedBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, preferredMime, 0.92));
            if (!normalizedBlob) {
                return file;
            }
            const nextExt = preferredMime === 'image/png' ? 'png' : 'jpg';
            const baseName = file.name.replace(/\.[^.]+$/u, '');
            return new File([normalizedBlob], `${baseName || 'image'}.${nextExt}`, { type: preferredMime });
        } finally {
            bitmap.close();
        }
    } catch {
        return file;
    }
}

function estimateDocumentWidth(pageCount: number, gridColumns: number): number {
    const cols = Math.min(pageCount || 1, gridColumns);
    return Math.max(240, cols * (CARD_WIDTH + CARD_GAP) + 20);
}

function estimateDocumentHeight(pageCount: number, gridColumns: number): number {
    const cols = Math.min(pageCount || 1, gridColumns);
    const rows = Math.ceil(pageCount / cols) || 1;
    return Math.max(DOC_BLOCK_HEIGHT, rows * (CARD_HEIGHT + CARD_GAP) + 60);
}

function placeNewDocumentsInRows(
    existingDocs: IStudioDocument[],
    drafts: NewDocumentDraft[],
    viewportWidth: number,
    gridColumns: number
): IStudioDocument[] {
    if (drafts.length === 0) {
        return [];
    }

    const startX = DOC_WRAP_PADDING_X;
    const startY = Math.max(
        DOC_WRAP_PADDING_Y,
        ...existingDocs.map((doc) => doc.y + estimateDocumentHeight(doc.pages.length, gridColumns) + DOC_WRAP_GAP_Y),
    );
    const usableWidth = Math.max(420, viewportWidth - DOC_WRAP_PADDING_X * 2);

    const positioned: IStudioDocument[] = [];
    let cursorX = startX;
    let cursorY = startY;
    let rowHeight = 0;

    for (const draft of drafts) {
        const { pageCount, ...draftFields } = draft;
        const totalPages = pageCount ?? draft.pages.length;
        const width = estimateDocumentWidth(totalPages, gridColumns);
        const height = estimateDocumentHeight(totalPages, gridColumns);
        const wouldOverflow = cursorX !== startX && (cursorX - startX + width > usableWidth);

        if (wouldOverflow) {
            cursorX = startX;
            cursorY += rowHeight + DOC_WRAP_GAP_Y;
            rowHeight = 0;
        }

        positioned.push({
            ...draftFields,
            x: cursorX,
            y: cursorY,
        });

        cursorX += width + DOC_WRAP_GAP_X;
        rowHeight = Math.max(rowHeight, height);
    }

    return positioned;
}

function computeDocumentsBounds(docs: IStudioDocument[], gridColumns: number): { minX: number; minY: number; maxX: number; maxY: number } {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const doc of docs) {
        const docWidth = estimateDocumentWidth(doc.pages.length, gridColumns);
        const docHeight = estimateDocumentHeight(doc.pages.length, gridColumns);
        minX = Math.min(minX, doc.x - 20);
        minY = Math.min(minY, doc.y - 40);
        maxX = Math.max(maxX, doc.x + docWidth + 20);
        maxY = Math.max(maxY, doc.y + docHeight + 20);
    }

    return { minX, minY, maxX, maxY };
}

export function StudioShell({ onFilesDropped }: StudioShellProps) {
    const uiRunIdRef = useRef(crypto.randomUUID());
    const [dimensions, setDimensions] = useState({ width: window.innerWidth, height: window.innerHeight });
    const studioViewScale = useStudioStore((s: StudioState) => s.studioViewScale);
    const studioViewPosition = useStudioStore((s: StudioState) => s.studioViewPosition);
    const setStudioViewport = useStudioStore((s: StudioState) => s.setStudioViewport);
    const gridColumns = useStudioStore((s: StudioState) => s.gridColumns);
    const setGridColumns = useStudioStore((s: StudioState) => s.setGridColumns);
    const [viewScale, setViewScale] = useState(studioViewScale);
    const [viewPosition, setViewPosition] = useState(studioViewPosition);
    const containerRef = useRef<HTMLDivElement>(null);
    const uploadInputRef = useRef<HTMLInputElement | null>(null);
    const stageRef = useRef<Konva.Stage | null>(null);
    const stagePixelRatio = Math.max(1, Math.ceil(window.devicePixelRatio || 1));
    /**
     * Box selection is a Shift gesture: plain drag on the canvas has always panned, and swapping
     * that for a marquee would take away the only way to move around a large workspace. Shift is
     * already the modifier that adds to the selection (Shift-click), so dragging with it selects a
     * range instead of one page.
     */
    const [isShiftDown, setIsShiftDown] = useState(false);
    const marqueeRectRef = useRef<Konva.Rect | null>(null);
    /**
     * Releasing the mouse before Shift is common, and the click that follows the marquee would
     * clear the selection the marquee just made. The timestamp, not a bare flag, keeps a stray
     * value from swallowing a later intentional click on the background.
     */
    const marqueeJustFinishedRef = useRef(0);
    const marqueeRef = useRef<{
        start: { x: number; y: number };
        baseSelection: { docId: string; pageId: string }[];
        moved: boolean;
    } | null>(null);
    // Read through a ref so the mobile fit can focus the active workspace without
    // making `fitToDocuments` change identity on every workspace switch (which
    // would re-fit the desktop viewport each time).
    const activeDocumentIdRef = useRef<string | null>(null);

    const location = useLocation();
    const navigate = useNavigate();
    const { runtime } = usePlatform();
    // Set only while the password dialog is open for this file, so the dialog's decrypt callback
    // knows which stored document to unlock.
    const pendingUnlockFileIdRef = useRef<string | null>(null);
    const decryptPendingFile = useCallback(
        (_file: File, password: string) => {
            const fileId = pendingUnlockFileIdRef.current;
            if (!fileId) {
                return Promise.reject(new Error('No document is waiting to be unlocked.'));
            }
            return decryptPdfInWorker(runtime, fileId, password);
        },
        [runtime],
    );
    const protectedPdfPrompt = useProtectedPdfPrompt(decryptPendingFile);
    const [billingContext, setBillingContext] = useState(() => runtime.billing.getContext());

    useEffect(() => {
        return runtime.billing.subscribe((ctx) => {
            setBillingContext(ctx);
        });
    }, [runtime.billing]);

    const isDraggingFile = useStudioStore((s: StudioState) => s.isDraggingFile);
    const setDraggingFile = useStudioStore((s: StudioState) => s.setDraggingFile);
    const documents = useStudioStore((s: StudioState) => s.documents);
    const detachedPages = useStudioStore((s: StudioState) => s.detachedPages);
    const addDocument = useStudioStore((s: StudioState) => s.addDocument);
    const appendPages = useStudioStore((s: StudioState) => s.appendPages);
    const setDocuments = useStudioStore((s: StudioState) => s.setDocuments);
    const setActiveDocument = useStudioStore((s: StudioState) => s.setActiveDocument);
    const activeDocumentId = useStudioStore((s: StudioState) => s.activeDocumentId);
    const createCheckpoint = useHistoryStore((s) => s.createCheckpoint);
    const undoHistory = useHistoryStore((s) => s.undo);
    const redoHistory = useHistoryStore((s) => s.redo);
    const isHistoryOpen = useStudioStore((s: StudioState) => s.isHistoryOpen);
    const setHistoryOpen = useStudioStore((s: StudioState) => s.setHistoryOpen);
    const renamingDocId = useStudioStore((s: StudioState) => s.renamingDocId);
    const setRenamingDocId = useStudioStore((s: StudioState) => s.setRenamingDocId);
    const selection = useStudioStore((s: StudioState) => s.selection);
    const setSelection = useStudioStore((s: StudioState) => s.setSelection);
    const setInteractionMode = useStudioStore((s: StudioState) => s.setInteractionMode);
    const startEditSession = useStudioStore((s: StudioState) => s.startEditSession);
    const editSession = useStudioStore((s: StudioState) => s.editSession);
    const clearEditSession = useStudioStore((s: StudioState) => s.clearEditSession);
    const updateDocument = useStudioStore((s: StudioState) => s.updateDocument);
    const activeDocument = useMemo(
        () => documents.find((doc) => doc.id === activeDocumentId) ?? null,
        [activeDocumentId, documents],
    );
    const hasFiles = documents.length > 0 || detachedPages.length > 0;
    const mergeTargets = useMemo(
        () => documents
            .filter((doc) => doc.id !== activeDocumentId)
            .map((doc) => ({ id: doc.id, name: doc.name })),
        [activeDocumentId, documents],
    );
    const pageClipboardRef = useRef<PageItem[]>([]);
    const [hasClipboardPages, setHasClipboardPages] = useState(false);
    const isMobileLayout = dimensions.width <= STUDIO_MOBILE_BREAKPOINT;
    const [isToolSheetOpen, setIsToolSheetOpen] = useState(false);
    // Pages are one-per-row on a phone: a 2-up grid inside a 390px canvas fits
    // at ~45%, which is unreadable, and it is the first thing a mobile visitor sees.
    const layoutGridColumns = isMobileLayout ? STUDIO_MOBILE_GRID_COLUMNS : gridColumns;
    const canvasDimensions = useMemo(
        () => ({
            width: Math.max(0, dimensions.width - (isMobileLayout ? 0 : STUDIO_TOOL_RAIL_WIDTH)),
            height: dimensions.height,
        }),
        [dimensions.height, dimensions.width, isMobileLayout],
    );

    useEffect(() => {
        activeDocumentIdRef.current = activeDocumentId;
    }, [activeDocumentId]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== 'Shift') return;
            setIsShiftDown(event.type === 'keydown');
        };
        // A window that loses focus never delivers the keyup, which would leave the canvas unable
        // to pan until Shift is tapped again.
        const resetOnBlur = () => setIsShiftDown(false);
        window.addEventListener('keydown', onKey);
        window.addEventListener('keyup', onKey);
        window.addEventListener('blur', resetOnBlur);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('keyup', onKey);
            window.removeEventListener('blur', resetOnBlur);
        };
    }, []);

    /** Client coordinates -> stage-local coordinates (undoes pan and zoom). */
    const stagePointFromClient = useCallback((clientX: number, clientY: number) => {
        const stage = stageRef.current;
        if (!stage) return null;
        const box = stage.container().getBoundingClientRect();
        return stage.getAbsoluteTransform().copy().invert().point({
            x: clientX - box.left,
            y: clientY - box.top,
        });
    }, []);

    const handleCanvasMouseDown = useCallback((event: KonvaEventObject<MouseEvent>) => {
        if (!event.evt.shiftKey) {
            return;
        }
        const stage = stageRef.current;
        if (!stage) {
            return;
        }
        const state = useStudioStore.getState();
        if (state.documents.length === 0 && state.detachedPages.length === 0) {
            return;
        }
        const pointer = stage.getPointerPosition();
        if (!pointer) {
            return;
        }
        event.evt.preventDefault();
        const start = stage.getAbsoluteTransform().copy().invert().point(pointer);
        marqueeRef.current = { start, baseSelection: state.selection, moved: false };
        marqueeRectRef.current?.setAttrs({ x: start.x, y: start.y, width: 0, height: 0, visible: true });
        marqueeRectRef.current?.getLayer()?.batchDraw();
    }, []);

    // Listeners live on the window so the box keeps following the pointer over the viewport
    // controls and off the canvas edge.
    useEffect(() => {
        const redrawMarquee = () => marqueeRectRef.current?.getLayer()?.batchDraw();

        const handleMove = (event: PointerEvent) => {
            const marquee = marqueeRef.current;
            if (!marquee) return;
            const point = stagePointFromClient(event.clientX, event.clientY);
            if (!point) return;
            const box = rectFromPoints(marquee.start, point);
            if (!marquee.moved) {
                const screenSize = Math.max(box.width, box.height) * (stageRef.current?.scaleX() ?? 1);
                marquee.moved = screenSize > 3;
            }
            marqueeRectRef.current?.setAttrs({ x: box.x, y: box.y, width: box.width, height: box.height });
            redrawMarquee();
        };

        const handleUp = (event: PointerEvent) => {
            const marquee = marqueeRef.current;
            if (!marquee) return;
            marqueeRef.current = null;
            marqueeRectRef.current?.setAttrs({ visible: false });
            redrawMarquee();
            // A Shift-click without movement is the existing toggle gesture, not a marquee.
            if (!marquee.moved) return;
            marqueeJustFinishedRef.current = performance.now();
            const point = stagePointFromClient(event.clientX, event.clientY);
            if (!point) return;
            const box = rectFromPoints(marquee.start, point);
            const state = useStudioStore.getState();
            const columns = window.innerWidth <= STUDIO_MOBILE_BREAKPOINT
                ? STUDIO_MOBILE_GRID_COLUMNS
                : state.gridColumns;
            const hits: { docId: string; pageId: string }[] = [];
            for (const doc of state.documents) {
                const docColumns = pageGridColumns(doc.pages.length, columns);
                doc.pages.forEach((page, index) => {
                    const slot = pageRectInDocument(index, docColumns);
                    const pageRect = { ...slot, x: doc.x + slot.x, y: doc.y + slot.y };
                    if (rectanglesIntersect(box, pageRect)) {
                        hits.push({ docId: doc.id, pageId: page.id });
                    }
                });
            }
            if (hits.length === 0) {
                return;
            }
            // Shift means "add": a marquee that starts on an existing selection extends it, the
            // same way Shift-click does, and the count chip shows the total.
            const next = [...marquee.baseSelection];
            for (const hit of hits) {
                if (!next.some((item) => item.pageId === hit.pageId)) {
                    next.push(hit);
                }
            }
            state.setSelection(next);
        };

        window.addEventListener('pointermove', handleMove);
        window.addEventListener('pointerup', handleUp);
        window.addEventListener('pointercancel', handleUp);
        return () => {
            window.removeEventListener('pointermove', handleMove);
            window.removeEventListener('pointerup', handleUp);
            window.removeEventListener('pointercancel', handleUp);
        };
    }, [stagePointFromClient]);

    const dotPatternCanvas = useMemo(() => {
        const size = 20;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        if (ctx) {
            ctx.fillStyle = '#f0efed';
            ctx.fillRect(0, 0, size, size);
            ctx.fillStyle = '#b4b4b0';
            ctx.beginPath();
            ctx.arc(size / 2, size / 2, 1, 0, Math.PI * 2);
            ctx.fill();
        }
        return c as unknown as HTMLImageElement;
    }, []);

    // Active tool overlay — 'edit' or convert tool id
    type OverlayMode = 'edit' | StudioConvertToolId | 'privacy-audit' | 'agent';
    const [overlayMode, setOverlayMode] = useState<OverlayMode | null>(null);
    const [paywallReason, setPaywallReason] = useState<string | null>(null);
    const [uploadAttention, setUploadAttention] = useState(false);
    // The canvas' whole point is moving pages between workspaces and nothing used to say so once
    // the empty state was gone: this tip teaches it exactly when a second workspace exists.
    const [isMergeTipDismissed, setIsMergeTipDismissed] = useState(() => {
        try {
            return window.localStorage.getItem(STUDIO_MERGE_TIP_KEY) === '1';
        } catch {
            return true;
        }
    });
    // The armed tool lives in a ref: it must be cleared synchronously, otherwise a store-driven
    // re-render can re-enter the effect and run the tool several times (which burned three free
    // daily runs at once before this guard).
    const pendingCanvasToolRef = useRef<string | null>(null);
    // Merge can only run once the whole batch has landed: a two-file merge page must not fire
    // while the second file is still being read.
    const isImportingRef = useRef(false);
    const [hasPendingCanvasTool] = useState(() => {
        if (typeof window === 'undefined') {
            return false;
        }
        const requested = new URLSearchParams(window.location.search).get('tool');
        // Privacy Check is a rail utility, not a canvas tool, but the redacted-file checker page
        // links straight into it with ?tool=privacy-audit.
        if (!requested || !(isCanvasTool(requested) || requested === 'privacy-audit' || requested === 'merge-pdf')) {
            return false;
        }
        pendingCanvasToolRef.current = requested;
        return true;
    });
    // Exact-size landing pages deep link ?target=<KB>; the Compress panel consumes it on mount.
    const [pendingCompressTargetKb, setPendingCompressTargetKb] = useState<number | null>(() => {
        if (typeof window === 'undefined') {
            return null;
        }
        return parseCompressTargetKb(new URLSearchParams(window.location.search).get('target'));
    });
    const [isCoarsePointer, setIsCoarsePointer] = useState(() => (
        typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(pointer: coarse)').matches
    ));

    useEffect(() => {
        if (typeof window.matchMedia !== 'function') {
            return;
        }
        const query = window.matchMedia('(pointer: coarse)');
        const handleChange = () => setIsCoarsePointer(query.matches);
        query.addEventListener?.('change', handleChange);
        return () => query.removeEventListener?.('change', handleChange);
    }, []);

    useEffect(() => {
        setStudioViewport(viewScale, viewPosition, canvasDimensions);
    }, [canvasDimensions, setStudioViewport, viewPosition, viewScale]);

    const notifyStudioError = useCallback((message: string) => {
        runtime.telemetry.track({
            type: 'UI_TOAST_SHOWN',
            runId: uiRunIdRef.current,
            toolId: 'studio',
            message,
            level: 'error',
        });
    }, [runtime.telemetry]);

    const fitToDocuments = useCallback((targetDocs: IStudioDocument[]) => {
        if (targetDocs.length === 0) {
            setViewScale(1);
            setViewPosition({ x: 0, y: 0 });
            return;
        }

        if (isMobileLayout) {
            // Fitting every workspace into a 390px canvas lands near 45% and the page
            // text disappears. Width is the constraint that matters on a phone;
            // scrolling down through the pages is the expected gesture.
            const focusDoc = targetDocs.find((doc) => doc.id === activeDocumentIdRef.current) ?? targetDocs[0];
            const focusWidth = estimateDocumentWidth(focusDoc.pages.length, STUDIO_MOBILE_GRID_COLUMNS);
            const mobileScale = clampScale(
                (canvasDimensions.width - STUDIO_MOBILE_SIDE_PADDING * 2) / focusWidth,
            );
            const focusHeight = estimateDocumentHeight(focusDoc.pages.length, STUDIO_MOBILE_GRID_COLUMNS);
            setViewScale(mobileScale);
            setViewPosition({
                x: (canvasDimensions.width - focusWidth * mobileScale) / 2 - focusDoc.x * mobileScale,
                y: Math.max(
                    STUDIO_MOBILE_SIDE_PADDING,
                    (canvasDimensions.height - focusHeight * mobileScale) / 2,
                ) - focusDoc.y * mobileScale,
            });
            return;
        }

        const bounds = computeDocumentsBounds(targetDocs, layoutGridColumns);
        const boundsWidth = Math.max(1, bounds.maxX - bounds.minX);
        const boundsHeight = Math.max(1, bounds.maxY - bounds.minY);
        const padding = 56;
        const fitScale = clampScale(Math.min(
            (canvasDimensions.width - padding * 2) / boundsWidth,
            (canvasDimensions.height - padding * 2) / boundsHeight,
        ));
        const contentWidth = boundsWidth * fitScale;
        const contentHeight = boundsHeight * fitScale;
        const nextX = (canvasDimensions.width - contentWidth) / 2 - bounds.minX * fitScale;
        const nextY = (canvasDimensions.height - contentHeight) / 2 - bounds.minY * fitScale;

        setViewScale(fitScale);
        setViewPosition({ x: nextX, y: nextY });
    }, [canvasDimensions.height, canvasDimensions.width, isMobileLayout, layoutGridColumns]);

    const resolveEditTarget = useCallback(() => {
        const selectedPage = selection.length >= 1
            ? (() => {
                const target = selection[0];
                const doc = documents.find((item) => item.id === target.docId) ?? null;
                const page = doc?.pages.find((item) => item.id === target.pageId) ?? null;
                return doc && page ? { doc, page } : null;
            })()
            : null;
        const activeDocWithPage = activeDocument?.pages[0]
            ? { doc: activeDocument, page: activeDocument.pages[0] }
            : null;
        const fallbackDoc = documents.find((doc) => doc.pages[0]) ?? null;
        const fallbackPage = fallbackDoc?.pages[0] ?? null;
        return selectedPage ?? activeDocWithPage ?? (fallbackDoc && fallbackPage ? { doc: fallbackDoc, page: fallbackPage } : null);
    }, [activeDocument, documents, selection]);

    const _zoomToDocument = useCallback((doc: IStudioDocument) => {
        const MIN_READABLE_SCALE = 1.4;
        if (viewScale >= MIN_READABLE_SCALE) return;

        const docWidth = estimateDocumentWidth(doc.pages.length, layoutGridColumns);
        const docHeight = estimateDocumentHeight(doc.pages.length, layoutGridColumns);
        const padding = 56;
        const fitScale = clampScale(Math.min(
            (canvasDimensions.width - padding * 2) / docWidth,
            (canvasDimensions.height - padding * 2) / docHeight,
        ));
        const targetScale = Math.max(MIN_READABLE_SCALE, fitScale);
        const contentWidth = docWidth * targetScale;
        const contentHeight = docHeight * targetScale;
        const nextX = (canvasDimensions.width - contentWidth) / 2 - doc.x * targetScale;
        const nextY = (canvasDimensions.height - contentHeight) / 2 - doc.y * targetScale;

        setViewScale(targetScale);
        setViewPosition({ x: nextX, y: nextY });
    }, [canvasDimensions.height, canvasDimensions.width, layoutGridColumns, viewScale]);

    const dismissMergeTip = useCallback(() => {
        setIsMergeTipDismissed(true);
        try {
            window.localStorage.setItem(STUDIO_MERGE_TIP_KEY, '1');
        } catch {
            /* best-effort: private mode must not break the canvas */
        }
    }, []);

    const handleOverlayClose = useCallback(() => {
        setOverlayMode(null);
        clearEditSession();
        setInteractionMode(null);
    }, [clearEditSession, setInteractionMode]);

    const handleConvertOverlayClose = useCallback(() => {
        setPendingCompressTargetKb(null);
        handleOverlayClose();
    }, [handleOverlayClose]);

    const startEditFromCanvas = useCallback((initialTool: StudioEditToolId) => {
        const target = resolveEditTarget();
        if (!target) return;

        startEditSession({
            docId: target.doc.id,
            pageId: target.page.id,
            pageIndex: target.page.pageIndex,
            fileId: target.page.fileId,
            initialTool,
        });
        setSelection([{ docId: target.doc.id, pageId: target.page.id }]);
        setInteractionMode('edit');
        setOverlayMode('edit');
    }, [resolveEditTarget, startEditSession, setSelection, setInteractionMode]);

    const startConvertFromCanvas = useCallback((tool: StudioConvertToolId | 'privacy-audit') => {
        if (!hasFiles) return;
        setInteractionMode('convert');
        setOverlayMode(tool);
    }, [hasFiles, setInteractionMode]);

    const handleToolClick = useCallback((tool: string) => {
        // Connecting an agent is setup, not a document job: it opens without a file on the canvas.
        if (tool === 'agent') {
            setOverlayMode('agent');
            return;
        }
        const billingContext = runtime.billing.getContext();
        const editToolIds: string[] = CANVAS_EDIT_TOOLS;

        if (editToolIds.includes(tool)) {
            startEditFromCanvas(tool as StudioEditToolId);
        } else {
            startConvertFromCanvas(tool as StudioConvertToolId | 'privacy-audit');
        }
    }, [startEditFromCanvas, startConvertFromCanvas, runtime.billing, runtime.telemetry]);

    const handleHistoryToggle = useCallback(() => {
        setHistoryOpen(!isHistoryOpen);
    }, [isHistoryOpen, setHistoryOpen]);

    const handleNewSpace = useCallback(() => {
        const maxY = documents.reduce((acc, doc) => Math.max(acc, doc.y + 120), 80);
        const nextDocId = crypto.randomUUID();
        addDocument({
            id: nextDocId,
            name: `Workspace ${documents.length + 1}`,
            x: 100,
            y: hasFiles ? maxY + 40 : 100,
            pages: [],
            allowEmpty: true,
            includeInExport: true,
            isModified: true,
        });
        setActiveDocument(nextDocId);
        void createCheckpoint(runtime.vfs, 'system', 'Created Workspace');
    }, [addDocument, createCheckpoint, documents, hasFiles, runtime.billing, runtime.telemetry, runtime.vfs, setActiveDocument]);

    const railActiveTool = overlayMode === 'edit'
        ? editSession?.activeTool ?? null
        : overlayMode ?? editSession?.activeTool ?? null;

    const zoomAtScreenPoint = useCallback((point: { x: number; y: number }, direction: 'in' | 'out') => {
        const oldScale = viewScale;
        const factor = direction === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP;
        const nextScale = clampScale(oldScale * factor);
        if (Math.abs(nextScale - oldScale) < 0.0001) {
            return;
        }

        const worldX = (point.x - viewPosition.x) / oldScale;
        const worldY = (point.y - viewPosition.y) / oldScale;
        const nextX = point.x - worldX * nextScale;
        const nextY = point.y - worldY * nextScale;

        setViewScale(nextScale);
        setViewPosition({ x: nextX, y: nextY });
    }, [viewPosition.x, viewPosition.y, viewScale]);

    /**
     * Pinch-to-zoom. Konva has no multi-touch gesture support, and the stage had
     * only `onWheel` (desktop) plus the +/- buttons, so a phone could not zoom at
     * all. The gesture is driven imperatively on the Konva stage — a React state
     * update per touchmove would re-render every page object at 60fps — and only
     * committed to state when the fingers lift.
     */
    useEffect(() => {
        if (!isMobileLayout) {
            return;
        }
        const container = stageRef.current?.container();
        if (!container) {
            return;
        }

        let startDistance = 0;
        let startScale = 1;
        let anchorWorld: { x: number; y: number } | null = null;

        const touchCenter = (touches: TouchList): { x: number; y: number } => {
            const rect = container.getBoundingClientRect();
            return {
                x: (touches[0].clientX + touches[1].clientX) / 2 - rect.left,
                y: (touches[0].clientY + touches[1].clientY) / 2 - rect.top,
            };
        };

        const handleTouchStart = (event: TouchEvent) => {
            if (event.touches.length !== 2) {
                return;
            }
            const stage = stageRef.current;
            if (!stage) {
                return;
            }
            // The first finger may already have started a stage pan; a pinch must
            // own the gesture from here.
            stage.stopDrag();
            event.preventDefault();
            startDistance = Math.max(
                1,
                Math.hypot(
                    event.touches[0].clientX - event.touches[1].clientX,
                    event.touches[0].clientY - event.touches[1].clientY,
                ),
            );
            startScale = stage.scaleX();
            const center = touchCenter(event.touches);
            anchorWorld = {
                x: (center.x - stage.x()) / startScale,
                y: (center.y - stage.y()) / startScale,
            };
        };

        const handleTouchMove = (event: TouchEvent) => {
            if (event.touches.length !== 2 || !anchorWorld) {
                return;
            }
            const stage = stageRef.current;
            if (!stage) {
                return;
            }
            event.preventDefault();
            const distance = Math.max(
                1,
                Math.hypot(
                    event.touches[0].clientX - event.touches[1].clientX,
                    event.touches[0].clientY - event.touches[1].clientY,
                ),
            );
            const nextScale = clampScale(startScale * (distance / startDistance));
            const center = touchCenter(event.touches);
            stage.scale({ x: nextScale, y: nextScale });
            stage.position({
                x: center.x - anchorWorld.x * nextScale,
                y: center.y - anchorWorld.y * nextScale,
            });
            stage.batchDraw();
        };

        const handleTouchEnd = (event: TouchEvent) => {
            if (event.touches.length >= 2 || !anchorWorld) {
                return;
            }
            anchorWorld = null;
            const stage = stageRef.current;
            if (!stage) {
                return;
            }
            setViewScale(clampScale(stage.scaleX()));
            setViewPosition({ x: stage.x(), y: stage.y() });
        };

        container.addEventListener('touchstart', handleTouchStart, { passive: false });
        container.addEventListener('touchmove', handleTouchMove, { passive: false });
        container.addEventListener('touchend', handleTouchEnd);
        container.addEventListener('touchcancel', handleTouchEnd);
        return () => {
            container.removeEventListener('touchstart', handleTouchStart);
            container.removeEventListener('touchmove', handleTouchMove);
            container.removeEventListener('touchend', handleTouchEnd);
            container.removeEventListener('touchcancel', handleTouchEnd);
        };
    }, [isMobileLayout]);

    const buildPagesFromFileId = useCallback(async (fileId: string): Promise<{ name: string; pages: PageItem[] }> => {
        const pdfjs = await getPdfJs();
        const entry = await runtime.vfs.read(fileId);
        const blob = await entry.getBlob();
        const buffer = await blob.arrayBuffer();
        const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
        const pdf = await loadingTask.promise;
        const numPages = pdf.numPages;

        const pages: PageItem[] = [];
        for (let i = 0; i < numPages; i++) {
            const page = await pdf.getPage(i + 1);
            const thumb = await ThumbnailService.generateThumbnailFromPage(page);
            pages.push({
                id: crypto.randomUUID(),
                fileId,
                pageIndex: i,
                thumbnailUrl: thumb,
                rotation: 0
            });
        }

        await pdf.destroy();
        return { name: entry.getName(), pages };
    }, [runtime.vfs]);

    /**
     * The cleaned copy lands on the canvas as its own document: the user exports it through the usual
     * path, so the download quota and the paywall stay in one place instead of being re-implemented here.
     */
    const handlePrivacyCleanResult = useCallback(async (fileId: string, name: string) => {
        const built = await buildPagesFromFileId(fileId);
        const maxY = documents.reduce((acc, doc) => Math.max(acc, doc.y + 120), 80);
        const cleanedName = name.replace(/\.pdf$/i, '') || 'document';
        addDocument({
            id: crypto.randomUUID(),
            name: `${cleanedName} (cleaned)`,
            x: 100,
            y: hasFiles ? maxY + 40 : 100,
            pages: built.pages,
            includeInExport: true,
            isModified: false,
        });
    }, [addDocument, buildPagesFromFileId, documents, hasFiles]);

    const buildEncryptedFallbackFromSource = useCallback(async (
        fileId: string,
        sourceDoc: IStudioDocument,
    ): Promise<{ name: string; pages: PageItem[] }> => {
        const entry = await runtime.vfs.read(fileId);
        const pages = sourceDoc.pages.map((page) => ({
            id: crypto.randomUUID(),
            fileId,
            pageIndex: page.pageIndex,
            thumbnailUrl: page.thumbnailUrl,
            rotation: page.rotation,
        }));
        return { name: entry.getName(), pages };
    }, [runtime.vfs]);

    const applyReturnContext = useCallback((ctx: StudioReturnContext | undefined) => {
        if (!ctx) {
            return;
        }
        setActiveDocument(ctx.activeDocumentId);
        setSelection(ctx.selection);
        setInteractionMode(ctx.interactionMode);
        setViewScale(clampScale(ctx.viewScale));
        setViewPosition(ctx.viewPosition);
    }, [setActiveDocument, setInteractionMode, setSelection]);



    useEffect(() => {
        const handleResize = () => {
            if (containerRef.current) {
                setDimensions({
                    width: containerRef.current.offsetWidth,
                    height: containerRef.current.offsetHeight,
                });
            }
        };

        window.addEventListener('resize', handleResize);
        handleResize();
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        setDraggingFile(true);
    }, [setDraggingFile]);

    const handleDragLeave = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        setDraggingFile(false);
    }, [setDraggingFile]);

    const handleIncomingFiles = useCallback(async (files: File[], fromDrop: boolean) => {
        /** Workspaces created by this batch, in the order they were placed on the canvas. */
        const committedDocs: IStudioDocument[] = [];
        const uploadedFiles: File[] = [];
        /** Pages this batch actually put on the canvas, across every file: the size of the user's document. */
        let importedPageCount = 0;
        if (files.length === 0) {
            return;
        }
        isImportingRef.current = true;
        if (fromDrop) {
            onFilesDropped?.(files);
        }

        const billingContext = runtime.billing.getContext();
        // The canvas commits pages while the file is read; sharpening them at the same time would
        // compete with the import for the main thread. They are rendered right after it ends.
        pauseTileRendering();

        try {
            for (let file of files) {
                let writtenFileId: string | null = null;
                /** Pages already committed to the canvas for this file (0 means the file can still be dropped). */
                let committedPageCount = 0;
                try {
                    // If it's an image, wrap it in a PDF on the fly
                    if (file.type.startsWith('image/')) {
                        const normalizedImage = await normalizeImageFileForPdf(file);
                        const { PDFDocument } = await getPdfLib();
                        const pdfDoc = await PDFDocument.create();
                        const imageBytes = await normalizedImage.arrayBuffer();
                        let embeddedImage;
                        if (normalizedImage.type === 'image/jpeg' || normalizedImage.type === 'image/jpg' || normalizedImage.type === 'image/webp') {
                            embeddedImage = await pdfDoc.embedJpg(imageBytes);
                        } else if (normalizedImage.type === 'image/png') {
                            embeddedImage = await pdfDoc.embedPng(imageBytes);
                        } else {
                            throw new Error(`Unsupported image type: ${normalizedImage.type}`);
                        }

                        const { width, height } = embeddedImage.scale(1);
                        const page = pdfDoc.addPage([width, height]);
                        page.drawImage(embeddedImage, {
                            x: 0,
                            y: 0,
                            width,
                            height,
                        });

                        const pdfBytes = await pdfDoc.save();
                        const baseName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
                        file = new File([pdfBytes as any], `${baseName}.pdf`, { type: 'application/pdf' });
                    }

                    // 1. Save to VFS
                    const pdfjs = await getPdfJs();
                    // The VFS would refuse this write with a quota error; say which file and which
                    // limit before spending the read, and never tell an empty canvas to "close some
                    // documents".
                    const quotaRefusal = workspaceQuotaRefusal({
                        fileSize: file.size,
                        usedBytes: runtime.vfs.getQuotaUsage().totalBytes,
                        limitBytes: runtime.vfs.getQuotaPolicy().maxTotalBytes,
                    });
                    if (quotaRefusal) {
                        notifyStudioError(quotaRefusal);
                        continue;
                    }
                    let entry = await runtime.vfs.write(file);
                    writtenFileId = entry.id;
                    const buffer = await file.arrayBuffer();

                    // 2. Load PDF once
                    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
                    let pdf: Awaited<typeof loadingTask.promise>;
                    try {
                        pdf = await loadingTask.promise;
                    } catch (error) {
                        if (!isPasswordProtectedPdfError(error)) {
                            throw error;
                        }
                        // pdf.js says "No password given": ask for the password and import a decrypted
                        // copy instead of sending the user away with a library error.
                        await loadingTask.destroy().catch(() => undefined);
                        pendingUnlockFileIdRef.current = entry.id;
                        const unlocked = await protectedPdfPrompt.ask(file).finally(() => {
                            pendingUnlockFileIdRef.current = null;
                        });
                        if (!unlocked) {
                            await runtime.vfs.delete(entry.id).catch(() => undefined);
                            writtenFileId = null;
                            notifyStudioError(PASSWORD_PROTECTED_MESSAGE);
                            continue;
                        }
                        const unlockedFile = new File([unlocked], file.name, { type: 'application/pdf' });
                        pdf = await pdfjs.getDocument({ data: new Uint8Array(await unlockedFile.arrayBuffer()) }).promise;
                        file = unlockedFile;
                        await runtime.vfs.delete(entry.id).catch(() => undefined);
                        entry = await runtime.vfs.write(unlockedFile);
                        writtenFileId = entry.id;
                    }
                    const numPages = pdf.numPages;

                    // The workspace is placed from the page count the PDF declares, so the canvas can
                    // take the first page as soon as it is encoded instead of waiting for the last one.
                    const docId = crypto.randomUUID();
                    const [placed] = placeNewDocumentsInRows(
                        [...documents, ...committedDocs],
                        [{ id: docId, name: file.name, pages: [], isModified: false, pageCount: numPages }],
                        canvasDimensions.width,
                        layoutGridColumns,
                    );

                    // Every store write redraws the whole canvas, so the tail of a long file is committed
                    // in batches instead of page by page.
                    const pendingPages: PageItem[] = [];
                    const commitPendingPages = () => {
                        if (pendingPages.length === 0) {
                            return;
                        }
                        const batch = pendingPages.splice(0, pendingPages.length);
                        appendPages(docId, batch);
                        // Keep the local copy in sync: the placement of the next file and the final fit
                        // are computed from it, not from the store.
                        const committedIndex = committedDocs.findIndex((doc) => doc.id === docId);
                        if (committedIndex >= 0) {
                            const current = committedDocs[committedIndex];
                            committedDocs[committedIndex] = { ...current, pages: [...current.pages, ...batch] };
                        }
                    };

                    // 3. Generate pages and thumbnails, committing them as they arrive
                    for (let i = 0; i < numPages; i++) {
                        const page = await pdf.getPage(i + 1);
                        const thumb = await ThumbnailService.generateThumbnailFromPage(page);
                        const pageItem: PageItem = {
                            id: crypto.randomUUID(),
                            fileId: entry.id,
                            pageIndex: i,
                            thumbnailUrl: thumb,
                            rotation: 0
                        };

                        if (committedPageCount === 0) {
                            const committed: IStudioDocument = { ...placed, pages: [pageItem] };
                            addDocument(committed);
                            committedDocs.push(committed);
                            // Show the first page instead of leaving the user on an empty canvas.
                            fitToDocuments([...documents, ...committedDocs]);
                        } else {
                            pendingPages.push(pageItem);
                            if (pendingPages.length >= PAGE_COMMIT_BATCH_SIZE) {
                                commitPendingPages();
                            }
                        }
                        committedPageCount += 1;
                        importedPageCount += 1;
                    }
                    commitPendingPages();

                    // Clean up pdf object
                    await pdf.destroy();
                    uploadedFiles.push(file);
                } catch (error) {
                    // Only drop the stored file when nothing of it reached the canvas: a partially
                    // imported workspace keeps the pages it already got.
                    if (writtenFileId && committedPageCount === 0) {
                        await runtime.vfs.delete(writtenFileId).catch(() => undefined);
                    }
                    console.error('Failed to load file into Studio:', error);
                    if (isVfsQuotaExceededError(error)) {
                        notifyStudioError('Storage quota exceeded. Close some documents or clear the workspace and try again.');
                    } else {
                        notifyStudioError(importFailureMessage(error));
                    }
                }
            }
        } finally {
            resumeTileRendering();
            isImportingRef.current = false;
        }

        const positionedDocs = committedDocs;

        if (positionedDocs.length > 0) {
            runtime.telemetry.track({
                type: 'APP_FILE_UPLOADED',
                flowId: getOrCreateFlowId(),
                toolId: 'studio',
                fileCount: uploadedFiles.length,
                mimeCategory: uploadedFiles[0]?.type.startsWith('image/')
                  ? 'image'
                  : uploadedFiles[0]?.type === 'application/pdf'
                    ? 'pdf'
                    : (uploadedFiles[0]?.type.split('/')[0] || 'unknown'),
                totalBytes: uploadedFiles.reduce((sum, file) => sum + file.size, 0),
                source: 'studio',
                // The two numbers the product decision hangs on: how big the document is, and whether the
                // multi-document canvas is actually in play.
                pageCount: importedPageCount,
                workspaceDocumentCount: documents.length + positionedDocs.length,
            });
            setUploadAttention(false);
            fitToDocuments([...documents, ...positionedDocs]);
            void createCheckpoint(runtime.vfs, 'upload', `Uploaded ${positionedDocs.length} ${positionedDocs.length === 1 ? 'file' : 'files'}`);
        }

        // Do the merge here, synchronously after the batch, instead of waiting for the effect:
        // the last `await` of the import can flush the effect while the ref still marks the
        // batch as in flight, and no later state change would retrigger it.
        if (pendingCanvasToolRef.current === 'merge-pdf') {
            const usable = [...documents, ...positionedDocs].filter((doc) => doc.pages.length > 0);
            pendingCanvasToolRef.current = null;
            if (usable.length === 2) {
                mergePagesIntoWorkspace(runtime, {
                    sourceDocId: usable[1].id,
                    targetDocId: usable[0].id,
                    selection: [],
                    method: 'button',
                });
            }
        }
    }, [addDocument, appendPages, canvasDimensions.width, createCheckpoint, documents, fitToDocuments, layoutGridColumns, notifyStudioError, onFilesDropped, protectedPdfPrompt.ask, runtime, runtime.telemetry, runtime.vfs]);

    const handleDrop = useCallback(async (e: React.DragEvent) => {
        e.preventDefault();
        setDraggingFile(false);
        await handleIncomingFiles(Array.from(e.dataTransfer.files), true);
    }, [handleIncomingFiles, setDraggingFile]);

    const handleUploadInputChange = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files ?? []);
        await handleIncomingFiles(files, false);
        event.target.value = '';
    }, [handleIncomingFiles]);

    const openUploadDialog = useCallback(() => {
        setUploadAttention(false);
        uploadInputRef.current?.click();
    }, []);

    const handleEmptyStateUpload = useCallback(() => {
        runtime.telemetry.track({
            type: 'STUDIO_EMPTY_STATE_CTA',
            runId: uiRunIdRef.current,
            action: 'upload',
        });
        openUploadDialog();
    }, [openUploadDialog, runtime.telemetry]);

    /**
     * Cmd/Ctrl+A takes the active workspace, and only falls back to the whole canvas when no
     * workspace is active: one keystroke must never arm a delete across every document.
     */
    const selectAllPages = useCallback(() => {
        const activeDoc = documents.find((doc) => doc.id === activeDocumentId);
        const targetDocs = activeDoc ? [activeDoc] : documents;
        const pages = targetDocs.flatMap((doc) => doc.pages.map((page) => ({ docId: doc.id, pageId: page.id })));
        if (pages.length === 0) {
            return false;
        }
        setSelection(pages);
        return true;
    }, [activeDocumentId, documents, setSelection]);

    const copySelectedPages = useCallback(() => {
        if (selection.length === 0) {
            return false;
        }
        const selectionSet = new Set(selection.map((item) => item.pageId));
        const orderedPages: PageItem[] = [];
        for (const doc of documents) {
            for (const page of doc.pages) {
                if (selectionSet.has(page.id)) {
                    orderedPages.push(page);
                }
            }
        }
        if (orderedPages.length === 0) {
            return false;
        }
        pageClipboardRef.current = orderedPages;
        setHasClipboardPages(true);
        return true;
    }, [documents, selection]);

    const pasteSelectedPages = useCallback(() => {
        if (!activeDocumentId || pageClipboardRef.current.length === 0) {
            return false;
        }
        const targetDoc = documents.find((doc) => doc.id === activeDocumentId);
        if (!targetDoc) {
            return false;
        }

        const clonedPages: PageItem[] = pageClipboardRef.current.map((page) => ({
            ...page,
            id: crypto.randomUUID(),
        }));
        const nextDocuments = documents.map((doc) => {
            if (doc.id !== activeDocumentId) {
                return doc;
            }
            return {
                ...doc,
                pages: [...doc.pages, ...clonedPages],
                isModified: true,
            };
        });
        setDocuments(nextDocuments);
        setSelection(clonedPages.map((page) => ({ docId: activeDocumentId, pageId: page.id })));
        // Without a checkpoint the paste could not be undone: merge/split/delete create one, paste
        // is the same kind of document mutation.
        void createCheckpoint(runtime.vfs, 'paste_pages', `Pasted ${clonedPages.length} ${clonedPages.length === 1 ? 'page' : 'pages'}`);
        return true;
    }, [activeDocumentId, createCheckpoint, documents, runtime.telemetry, runtime.billing, runtime.vfs, setDocuments, setSelection]);

    const handleMergePages = useCallback((targetDocId: string) => {
        const selectionOutsideTarget = selection.filter((item) => item.docId !== targetDocId);
        if (selection.length > 0 && selectionOutsideTarget.length === 0) {
            return;
        }
        const sourceDocId = selectionOutsideTarget[0]?.docId
            ?? activeDocumentId
            ?? documents.find((doc) => doc.id !== targetDocId)?.id;
        if (!sourceDocId || sourceDocId === targetDocId) {
            return;
        }
        mergePagesIntoWorkspace(runtime, { sourceDocId, targetDocId, selection, method: 'button' });
    }, [activeDocumentId, documents, runtime, selection]);

    useEffect(() => {
        const tool = pendingCanvasToolRef.current;
        if (!tool || !hasPendingCanvasTool || !hasFiles) {
            return;
        }
        // Wait for the whole upload batch: arming a merge after the first of two files would
        // merge half of the selection and leave the other file behind.
        if (isImportingRef.current) {
            return;
        }
        if (!documents.some((doc) => doc.pages.length > 0)) {
            return;
        }
        if (tool === 'merge-pdf') {
            pendingCanvasToolRef.current = null;
            const usable = documents.filter((doc) => doc.pages.length > 0);
            // Auto-merge only the page's exact case: two PDFs picked together become one document.
            // With more files the picker stays the user's choice. The first picked file keeps its
            // name and receives the second file's pages, so the merged order matches the selection.
            if (usable.length === 2) {
                mergePagesIntoWorkspace(runtime, {
                    sourceDocId: usable[1].id,
                    targetDocId: usable[0].id,
                    selection: [],
                    method: 'button',
                });
            }
            return;
        }
        pendingCanvasToolRef.current = null;
        handleToolClick(tool);
    }, [documents, handleToolClick, hasFiles, hasPendingCanvasTool, runtime]);


    const handleSplitPages = useCallback(() => {
        const sourceDocId = activeDocumentId;
        if (!sourceDocId) {
            return;
        }
        const sourceDoc = documents.find((doc) => doc.id === sourceDocId);
        if (!sourceDoc) {
            return;
        }
        const target = {
            id: crypto.randomUUID(),
            name: `${sourceDoc.name} (split)`,
            x: sourceDoc.x + estimateDocumentWidth(sourceDoc.pages.length, layoutGridColumns) + DOC_WRAP_GAP_X,
            y: sourceDoc.y,
        };
        const moved = splitPagesToNewWorkspace(runtime, { sourceDocId, selection, target });
        if (moved > 0) {
            fitToDocuments(useStudioStore.getState().documents);
        }
    }, [activeDocumentId, documents, fitToDocuments, layoutGridColumns, runtime, selection]);

    const handleDeleteSelectedPages = useCallback((method: 'button' | 'keyboard') => (
        deletePagesOp(runtime, { selection, method }) > 0
    ), [runtime, selection]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            const isTypingInInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
            if (isTypingInInput) {
                return;
            }

            const key = event.key.toLowerCase();
            const isModifierPressed = event.ctrlKey || event.metaKey;
            const isOpenShortcut = (event.ctrlKey || event.metaKey) && key === 'o';
            const isQuickUploadShortcut = !event.ctrlKey && !event.metaKey && !event.altKey && key === 'u';
            const isCopyShortcut = isModifierPressed && !event.shiftKey && !event.altKey && key === 'c';
            const isPasteShortcut = isModifierPressed && !event.shiftKey && !event.altKey && key === 'v';
            const isSelectAllShortcut = isModifierPressed && !event.shiftKey && !event.altKey && key === 'a';
            const isUndoShortcut = isModifierPressed && !event.altKey && key === 'z' && !event.shiftKey;
            const isRedoShortcut = isModifierPressed && !event.altKey
                && (key === 'y' || (key === 'z' && event.shiftKey));
            const isDeleteShortcut = !isModifierPressed
                && (event.key === 'Delete' || event.key === 'Backspace')
                && selection.length > 0;

            // The canvas editor keeps its own undo stack on the same keys; stepping the canvas
            // history underneath it would close the session out from under the user.
            if (!overlayMode && (isUndoShortcut || isRedoShortcut)) {
                if ((isRedoShortcut ? redoHistory() : undoHistory())) {
                    event.preventDefault();
                }
                return;
            }

            if (isSelectAllShortcut) {
                if (selectAllPages()) {
                    event.preventDefault();
                }
                return;
            }

            if (isDeleteShortcut) {
                if (handleDeleteSelectedPages('keyboard')) {
                    event.preventDefault();
                }
                return;
            }

            if (isCopyShortcut) {
                if (copySelectedPages()) {
                    event.preventDefault();
                }
                return;
            }

            if (isPasteShortcut) {
                if (pasteSelectedPages()) {
                    event.preventDefault();
                }
                return;
            }

            if (!isOpenShortcut && !isQuickUploadShortcut) {
                return;
            }

            event.preventDefault();
            openUploadDialog();
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [copySelectedPages, handleDeleteSelectedPages, openUploadDialog, overlayMode, pasteSelectedPages, redoHistory, selectAllPages, selection.length, undoHistory]);

    const handleStageWheel = useCallback((event: KonvaEventObject<WheelEvent>) => {
        const targetNode = event.target;
        const isOverDocument = Boolean(targetNode?.findAncestor('.document', true));
        const isOverPage = Boolean(targetNode?.findAncestor('.page-object', true));
        const isOverDetachedPage = Boolean(targetNode?.findAncestor('.detached-page-object', true));

        if (!isOverDocument && !isOverPage && !isOverDetachedPage) {
            return;
        }

        event.evt.preventDefault();
        const stage = stageRef.current;
        if (!stage) {
            return;
        }
        const pointer = stage.getPointerPosition();
        if (!pointer) {
            return;
        }
        zoomAtScreenPoint(pointer, event.evt.deltaY > 0 ? 'out' : 'in');
    }, [zoomAtScreenPoint]);

    const zoomIn = useCallback(() => {
        zoomAtScreenPoint({ x: canvasDimensions.width / 2, y: canvasDimensions.height / 2 }, 'in');
    }, [canvasDimensions.height, canvasDimensions.width, zoomAtScreenPoint]);

    const zoomOut = useCallback(() => {
        zoomAtScreenPoint({ x: canvasDimensions.width / 2, y: canvasDimensions.height / 2 }, 'out');
    }, [canvasDimensions.height, canvasDimensions.width, zoomAtScreenPoint]);

    useEffect(() => {
        const routeState = (location.state as StudioToolRouteState | null) ?? null;
        const toolResult = routeState?.studioToolResult;
        const returnContext = routeState?.studioReturnContext;
        if (!toolResult || toolResult.outputIds.length === 0) {
            if (routeState?.source === 'studio' && returnContext) {
                applyReturnContext(returnContext);
                navigate('/studio', { replace: true, state: null });
            }
            return;
        }

        let cancelled = false;
        void (async () => {
            const skippedOutputIds: string[] = [];
            try {
                const { outputIds, studioContext } = toolResult;
                const sourceDocId = studioContext?.documentId ?? studioContext?.selectedPages[0]?.docId ?? null;
                const sourceDoc = sourceDocId
                    ? documents.find((doc) => doc.id === sourceDocId) ?? null
                    : null;
                const returnDoc = returnContext?.activeDocumentId
                    ? documents.find((doc) => doc.id === returnContext.activeDocumentId) ?? null
                    : null;
                const fallbackDoc = sourceDoc ?? returnDoc;
                const newDocs: IStudioDocument[] = [];
                const billingContext = runtime.billing.getContext();

                for (let index = 0; index < outputIds.length; index += 1) {
                    let rebuilt: { name: string; pages: PageItem[] };
                    try {
                        rebuilt = await buildPagesFromFileId(outputIds[index]);
                    } catch (error) {
                        const isPasswordProtected = isPdfPasswordError(error);
                        const isProtectTool = toolResult.toolId === 'protect-pdf';
                        if (isProtectTool && isPasswordProtected && fallbackDoc) {
                            rebuilt = await buildEncryptedFallbackFromSource(outputIds[index], fallbackDoc);
                        } else {
                            skippedOutputIds.push(outputIds[index]);
                            throw error;
                        }
                    }
                    if (cancelled) {
                        break;
                    }

                    if (sourceDoc && toolResult.toolId === 'protect-pdf' && index > 0) {
                        skippedOutputIds.push(outputIds[index]);
                        continue;
                    }

                    const x = sourceDoc
                        ? sourceDoc.x + estimateDocumentWidth(sourceDoc.pages.length, layoutGridColumns) + DOC_WRAP_GAP_X + index * (CARD_WIDTH + DOC_WRAP_GAP_X)
                        : 100;
                    const y = sourceDoc ? sourceDoc.y : (100 + index * (estimateDocumentHeight(rebuilt.pages.length, layoutGridColumns) + 50));
                    newDocs.push({
                        id: crypto.randomUUID(),
                        name: rebuilt.name,
                        x,
                        y,
                        pages: rebuilt.pages,
                        isModified: true,
                    });
                }

                if (newDocs.length > 0) {
                    if (toolResult.toolId === 'protect-pdf' && sourceDoc) {
                        const protectedDoc = newDocs[0];
                        const nextDocuments = documents.map((doc) => {
                            if (doc.id !== sourceDoc.id) {
                                return doc;
                            }
                            return {
                                ...doc,
                                name: toProtectedName(doc.name),
                                pages: protectedDoc.pages,
                                isModified: true,
                            };
                        });
                        setDocuments(nextDocuments);
                        setActiveDocument(sourceDoc.id);
                    } else if (sourceDoc) {
                        const sourceIndex = documents.findIndex((doc) => doc.id === sourceDoc.id);
                        if (sourceIndex >= 0) {
                            const nextDocuments = [...documents];
                            nextDocuments.splice(sourceIndex + 1, 0, ...newDocs);
                            setDocuments(nextDocuments);
                        } else {
                            for (const doc of newDocs) {
                                addDocument(doc);
                            }
                        }
                    } else {
                        for (const doc of newDocs) {
                            addDocument(doc);
                        }
                    }
                    await createCheckpoint(runtime.vfs, 'convert', `Executed ${toolResult.toolId}`);
                }
                setSelection([]);
            } catch (error) {
                if (!cancelled) {
                    console.error('Failed to apply tool result in Studio:', error);
                    if (isVfsQuotaExceededError(error)) {
                        notifyStudioError('Storage quota exceeded. Close some documents or clear the workspace and try again.');
                    } else {
                        const message = error instanceof Error ? error.message : 'Failed to apply tool result in Studio.';
                        notifyStudioError(message);
                    }
                }
            } finally {
                for (const skippedOutputId of skippedOutputIds) {
                    await runtime.vfs.delete(skippedOutputId).catch(() => undefined);
                }
                if (!cancelled) {
                    applyReturnContext(returnContext);
                    navigate('/studio', { replace: true, state: null });
                }
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [
        addDocument,
        applyReturnContext,
        buildPagesFromFileId,
        buildEncryptedFallbackFromSource,
        createCheckpoint,
        documents,
        fitToDocuments,
        location.state,
        navigate,
        setDocuments,
        setActiveDocument,
        setInteractionMode,
        setSelection,
        layoutGridColumns,
        notifyStudioError,
        runtime.billing,
        runtime.telemetry,
    ]);

    useEffect(() => {
        if (documents.length === 0) {
            setViewScale(1);
            setViewPosition({ x: 0, y: 0 });
            return;
        }
        fitToDocuments(documents);
    }, [documents.length, fitToDocuments]);

    useEffect(() => {
        const checkTransferredFiles = async (): Promise<boolean> => {
            let fileTransferred = false;
            // 1. Check IndexedDB transfer database
            try {
                fileTransferred = await new Promise<boolean>((resolve) => {
                    const dbRequest = indexedDB.open('localpdf-transfer', 1);
                    dbRequest.onupgradeneeded = () => {
                        const db = dbRequest.result;
                        if (!db.objectStoreNames.contains('transfer-files')) {
                            db.createObjectStore('transfer-files', { keyPath: 'id' });
                        }
                    };
                    dbRequest.onsuccess = () => {
                        const db = dbRequest.result;
                        if (!db.objectStoreNames.contains('transfer-files')) {
                            db.close();
                            resolve(false);
                            return;
                        }
                        const tx = db.transaction('transfer-files', 'readwrite');
                        const store = tx.objectStore('transfer-files');
                        const getRequest = store.get('pending');

                        getRequest.onsuccess = () => {
                            const record = getRequest.result;
                            if (record) {
                                const { blob, name, type } = record;
                                const file = new File([blob], name, { type });
                                store.delete('pending');
                                void handleIncomingFiles([file], true);
                                resolve(true);
                            } else {
                                resolve(false);
                            }
                        };

                        tx.oncomplete = () => {
                            db.close();
                        };
                        tx.onerror = () => {
                            db.close();
                            resolve(false);
                        };
                    };
                    dbRequest.onerror = () => {
                        resolve(false);
                    };
                });
            } catch (err) {
                console.error('Failed to retrieve file from IndexedDB transfer', err);
            }

            if (fileTransferred) return true;

            // 2. Check sessionStorage fallback
            try {
                const transferData = window.sessionStorage.getItem('localpdf_transfer_file');
                if (transferData) {
                    const { name, type, dataUrl } = JSON.parse(transferData);
                    window.sessionStorage.removeItem('localpdf_transfer_file');
                    const res = await fetch(dataUrl);
                    const blob = await res.blob();
                    const file = new File([blob], name, { type });
                    void handleIncomingFiles([file], true);
                    return true;
                }
            } catch (err) {
                console.error('Failed to retrieve file from sessionStorage transfer', err);
            }
            return false;
        };

        const initWorkspace = async () => {
            const hasTransferred = await checkTransferredFiles();
            const params = new URLSearchParams(window.location.search);
            if (params.get('upload') === '1') {
                if (!hasTransferred) {
                    // A freshly loaded document has no transient activation, so the browser refuses
                    // to open the file picker here. Point at the upload control instead of failing
                    // silently behind the marketing CTA.
                    if (navigator.userActivation?.isActive) {
                        uploadInputRef.current?.click();
                    } else {
                        setUploadAttention(true);
                    }
                }
                navigate('/studio', { replace: true, state: location.state });
            }
        };

        void initWorkspace();
    }, [handleIncomingFiles, navigate, location.state]);

    const toolRailProps = {
        activeTool: railActiveTool,
        onToolClick: handleToolClick,
        onUpload: openUploadDialog,
        hasFiles,
        onNewSpace: handleNewSpace,
        onHistoryToggle: handleHistoryToggle,
        isHistoryOpen,
        plan: billingContext.plan,
        attentionOnUpload: uploadAttention,
        selectedPageCount: selection.length,
        activeWorkspaceName: activeDocument?.name,
        mergeTargets,
        onMergePages: handleMergePages,
        onSplitPages: handleSplitPages,
        onDeletePages: () => { handleDeleteSelectedPages('button'); },
    };

    return (
        <div
            ref={containerRef}
            className={`studio-shell-container ${isDraggingFile ? 'dragging' : ''}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            <div className="studio-shell-workspace">
                <StudioToolRail {...toolRailProps} />
                {/* Only once there is something to act on: before upload the empty
                    state owns the screen and every tool would be disabled. */}
                {isMobileLayout && hasFiles && (
                    <button
                        type="button"
                        className={`studio-mobile-tools-fab${isToolSheetOpen ? ' active' : ''}`}
                        onClick={() => { setIsToolSheetOpen((open) => !open); }}
                        aria-expanded={isToolSheetOpen}
                        aria-label="Open tools"
                    >
                        <LinearIcon name="tool" size={18} />
                        <span>Tools</span>
                    </button>
                )}
                <div className="studio-shell-canvas">
                    <Stage
                        ref={stageRef}
                        width={canvasDimensions.width}
                        height={canvasDimensions.height}
                        pixelRatio={stagePixelRatio}
                        // Shift turns the canvas into a selection surface; panning resumes as soon
                        // as the modifier is released, so the box gesture never pans by accident.
                        draggable={hasFiles && !isShiftDown}
                        x={viewPosition.x}
                        y={viewPosition.y}
                        scaleX={viewScale}
                        scaleY={viewScale}
                        onWheel={handleStageWheel}
                        onDragEnd={(event) => {
                            if (event.target !== event.currentTarget) {
                                return;
                            }
                            setViewPosition({
                                x: event.currentTarget.x(),
                                y: event.currentTarget.y(),
                            });
                        }}
                    >
                        <Layer>
                            <Rect
                                x={-5000}
                                y={-5000}
                                width={10000}
                                height={10000}
                                fillPatternImage={dotPatternCanvas}
                                fillPatternRepeat="repeat"
                                onMouseDown={handleCanvasMouseDown}
                                onClick={(event) => {
                                    // Shift belongs to the marquee; clearing after it would undo the
                                    // selection the same pointer release just made.
                                    if (event.evt.shiftKey || performance.now() - marqueeJustFinishedRef.current < 400) {
                                        return;
                                    }
                                    setSelection([]);
                                }}
                            />
                            {hasFiles && (
                                <>
                                    {documents.map((doc: IStudioDocument) => (
                                        <StudioDocument
                                            key={doc.id}
                                            doc={doc}
                                            gridColumnsOverride={isMobileLayout ? layoutGridColumns : undefined}
                                        />
                                    ))}
                                    {detachedPages.map((page) => (
                                        <DetachedPageObject key={page.id} page={page} />
                                    ))}
                                </>
                            )}
                            <Rect
                                ref={marqueeRectRef}
                                visible={false}
                                listening={false}
                                fill="rgba(35, 131, 226, 0.08)"
                                stroke="#2383e2"
                                strokeWidth={1}
                                strokeScaleEnabled={false}
                                dash={[4, 3]}
                            />
                        </Layer>
                    </Stage>
                    {!isMergeTipDismissed && documents.length >= 2 && (
                        <div className="studio-merge-tip" role="status">
                            <span className="studio-merge-tip-text">
                                Drag a page onto another workspace to merge the files
                            </span>
                            <button type="button" className="studio-merge-tip-dismiss" onClick={dismissMergeTip}>
                                Got it
                            </button>
                        </div>
                    )}
                    {!hasFiles && (
                        <div className="studio-empty-state" aria-live="polite">
                            <div className="studio-empty-state-icon" aria-hidden="true">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                            </div>
                            <h2 className="studio-empty-state-title">{isCoarsePointer ? 'Upload a PDF to get started' : 'Drop a PDF to get started'}</h2>
                            <p className="studio-empty-state-copy">All processing happens locally.<br/>Your files never leave your device.</p>
                            <div className="studio-empty-state-actions">
                                <button
                                    type="button"
                                    className={`studio-upload-btn studio-empty-state-upload-btn${uploadAttention ? ' studio-upload-btn--attention' : ''}`}
                                    onClick={handleEmptyStateUpload}
                                >
                                    <LinearIcon name="upload" size={18} />
                                    Upload PDF
                                </button>
                            </div>
                            {isCoarsePointer ? (
                                <div className="studio-empty-state-hints" aria-label="Studio tips">
                                    <span className="studio-empty-state-hint-sep">Tap Tools to merge, split, delete or convert pages</span>
                                </div>
                            ) : (
                                <>
                                    <div className="studio-empty-state-hints" aria-label="Studio shortcuts">
                                        <span className="studio-empty-state-hint">U</span>
                                        <span className="studio-empty-state-hint-label">UPLOAD</span>
                                        <span className="studio-empty-state-hint-sep">·</span>
                                        <span className="studio-empty-state-hint">⌘O</span>
                                        <span className="studio-empty-state-hint-label">OPEN</span>
                                        <span className="studio-empty-state-hint-sep">·</span>
                                        <span className="studio-empty-state-hint">DRAG &amp; DROP</span>
                                    </div>
                                    <div className="studio-empty-state-hints" aria-label="Studio tips">
                                        <span className="studio-empty-state-hint-drag">Drag a page onto another workspace to merge them</span>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                    <div className="studio-viewport-controls animate-fade-in">
                        <button className="studio-viewport-btn" onClick={zoomOut} title="Zoom out" disabled={!hasFiles}>−</button>
                        <span className="studio-viewport-scale">{Math.round(viewScale * 100)}%</span>
                        <button className="studio-viewport-btn" onClick={zoomIn} title="Zoom in" disabled={!hasFiles}>+</button>
                        <button className="studio-viewport-btn studio-viewport-btn-fit" onClick={() => fitToDocuments(documents)} title="Fit to screen" disabled={!hasFiles}>
                            Fit
                        </button>

                        {/* Grid density and the copy/paste keyboard affordances are
                            desktop-only: on a phone the canvas is always one column
                            and the bar has no room for them. */}
                        <span className="studio-viewport-bar-divider studio-viewport-desktop-only" />

                        <span className="studio-viewport-desktop-only studio-viewport-grid-group">
                            <button
                                className={`studio-viewport-btn ${gridColumns === 3 ? 'active' : ''}`}
                                onClick={() => setGridColumns(3)}
                                title="Grid: 3 columns"
                                disabled={!hasFiles}
                            >
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect></svg>
                            </button>
                            <button
                                className={`studio-viewport-btn ${gridColumns === 5 ? 'active' : ''}`}
                                onClick={() => setGridColumns(5)}
                                title="Grid: 5 columns overview"
                                disabled={!hasFiles}
                            >
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="3" y1="15" x2="21" y2="15"></line><line x1="9" y1="3" x2="9" y2="21"></line><line x1="15" y1="3" x2="15" y2="21"></line></svg>
                            </button>
                        </span>

                        <span className="studio-viewport-bar-divider studio-viewport-desktop-only" />

                        <button
                            className="studio-viewport-btn studio-viewport-desktop-only"
                            onClick={() => { copySelectedPages(); }}
                            title="Copy selected pages (Ctrl/Cmd+C)"
                            disabled={selection.length === 0}
                            style={selection.length === 0 ? { opacity: 0.4 } : undefined}
                        >
                            Copy
                        </button>
                        <button
                            className="studio-viewport-btn studio-viewport-desktop-only"
                            onClick={() => { pasteSelectedPages(); }}
                            title="Paste copied pages into the active workspace (Ctrl/Cmd+V)"
                            disabled={!activeDocumentId || !hasClipboardPages}
                            style={(!hasClipboardPages || !activeDocumentId) ? { opacity: 0.4 } : undefined}
                        >
                            Paste
                        </button>

                        <span className="studio-viewport-spacer" />

                        {selection.length === 0 && hasFiles && (
                            <span className="studio-viewport-hint studio-viewport-desktop-only">
                                Shift-drag to select pages · ⌘/Ctrl+A
                            </span>
                        )}
                        {selection.length > 0 && (
                            <span className="studio-viewport-selection-count" title={`${selection.length} selected pages`}>
                                {selection.length} selected
                            </span>
                        )}
                        <button
                            className={`studio-viewport-btn ${isHistoryOpen ? 'active' : ''}`}
                            onClick={() => setHistoryOpen(!isHistoryOpen)}
                            title={isHistoryOpen ? 'Hide history' : 'Show history'}
                        >
                            History
                        </button>
                    </div>
                </div>
            </div>
            <input
                ref={uploadInputRef}
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={handleUploadInputChange}
            />
            {isHistoryOpen && <StudioTimeline />}
            {isMobileLayout && (
                <StudioToolSheet
                    open={isToolSheetOpen}
                    onClose={() => { setIsToolSheetOpen(false); }}
                    {...toolRailProps}
                />
            )}
            {overlayMode && createPortal(
                <div className="studio-tool-overlay">
                    <Suspense fallback={null}>
                        {overlayMode === 'edit'
                            ? <StudioEditWorkspace onClose={handleOverlayClose} />
                            : overlayMode === 'auto-toc'
                                ? <AutoTocStudioPanelLazy onClose={handleOverlayClose} inputFileId={activeDocument?.pages[0]?.fileId ?? ''} fileName={activeDocument?.name ?? 'document.pdf'} runtime={runtime} />
                                : overlayMode === 'pdf-info'
                                    ? <PdfInfoStudioPanelLazy onClose={handleOverlayClose} inputFileId={activeDocument?.pages[0]?.fileId ?? ''} fileName={activeDocument?.name ?? 'document.pdf'} runtime={runtime} />
                                    : overlayMode === 'agent'
                                    ? <StudioAgentPanelLazy onClose={handleOverlayClose} runtime={runtime} />
                                    : overlayMode === 'privacy-audit'
                                        ? <StudioPrivacyAuditPanelLazy onClose={handleOverlayClose} inputFileId={activeDocument?.pages[0]?.fileId ?? ''} fileName={activeDocument?.name ?? 'document.pdf'} runtime={runtime} onCleanResult={handlePrivacyCleanResult} plan={billingContext.plan} />
                                        : <StudioConvertWorkspace onClose={handleConvertOverlayClose} initialTool={overlayMode} initialTargetKb={pendingCompressTargetKb} />
                        }
                    </Suspense>
                </div>,
                document.body
            )}
            {protectedPdfPrompt.element}
            {paywallReason && (
                <PaywallModal
                    toolId="studio"
                    toolName="Studio Tool"
                    reason="PRO_REQUIRED"
                    details={paywallReason}
                    onClose={() => setPaywallReason(null)}
                />
            )}
            {renamingDocId && (() => {
                const doc = documents.find((d) => d.id === renamingDocId);
                if (!doc) return null;
                return (
                    <StudioDialog
                        type="prompt"
                        title="Rename workspace"
                        defaultValue={doc.name}
                        onConfirm={(value) => {
                            updateDocument(renamingDocId, { name: value });
                            void createCheckpoint(runtime.vfs, 'space_rename', `Renamed to ${value}`);
                            setRenamingDocId(null);
                        }}
                        onCancel={() => setRenamingDocId(null)}
                    />
                );
            })()}
        </div>
    );
}
