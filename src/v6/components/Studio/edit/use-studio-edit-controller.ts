import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePlatform } from '../../../../app/react/platform-context';
import {
  PROTECT_ALREADY_ENCRYPTED_MESSAGE,
  PROTECT_INPUT_ALREADY_ENCRYPTED_CODE,
} from '../../../../../shared/protect-errors';
import type { IWorkerCommand, WorkerStudioEditElement } from '../../../../core/public/contracts';
import { defaultFilePreviewService } from '../../../preview/preview-service';
import {
    useStudioStore,
    type PageItem,
    type StudioDocument,
    type StudioEditToolId,
    type SaveCheckpointEntry,
} from '../studio-store';
import { useHistoryStore } from '../store/history-store';
import { buildTextEditCommitMetrics, resolveTextEditMode } from '../../../utils/studio-text-edit-metrics';
import {
    createEditHistory,
    currentEditHistoryEntry,
    pushEditHistory,
    redoEditHistory,
    undoEditHistory,
    type EditHistoryState,
} from '../store/edit-history-stack';
import { requestTextLayerSpans } from '../../../pdf/text-layer-client';
import { registerEmbeddedPreviewFonts } from '../embedded-preview-fonts';
import { CommandExecutor } from '../store/command-manager';
import type { StudioToolRouteState } from '../../../studio/navigation/studio-tool-context';
const USE_COMMAND_PATTERN_FOR_SAVES = true;
import {
    EditElement,
    FormFieldElement,
    ImageElement,
    ShapePreset,
    WatermarkElement,
    TextEditorState,
    InlineUiState,
    TextLayerSpan,
    EditorToolId
} from '../editor-types';
import { normalizeTextLayerSpans, type FontFamilyId } from '../inline-text-utils';
import {
  dedupeStackedTextLayerSpans,
  filterTextLayerSpansByEditedElements,
  isStudioTextEditV2Enabled,
} from '../../../../../shared/studio-text-edit';
import {
  mergeRedactVerifyStates,
  parseWorkerRedactVerify,
  trackRedactVerifyTelemetry,
  type StudioRedactVerifyState,
} from '../../../utils/redact-verify-ui';

export interface SelectedPage {
    docId: string;
    docName: string;
    page: PageItem;
    indexInDoc: number;
}

function buildSelectedPages(
    documents: StudioDocument[],
    selection: Array<{ docId: string; pageId: string }>,
): SelectedPage[] {
    const out: SelectedPage[] = [];
    for (const selected of selection) {
        const doc = documents.find((item) => item.id === selected.docId);
        if (!doc) continue;
        const indexInDoc = doc.pages.findIndex((page) => page.id === selected.pageId);
        if (indexInDoc < 0) continue;
        out.push({
            docId: doc.id,
            docName: doc.name,
            page: doc.pages[indexInDoc],
            indexInDoc,
        });
    }
    return out;
}

function buildTypedSignatureImage(value: string, fontSize: number): { dataUrl: string; width: number; height: number } | null {
    const safe = value.trim();
    if (!safe) {
        return null;
    }

    const resolvedFontSize = Math.max(12, Math.min(96, Math.round(fontSize || 30)));
    const paddingX = Math.max(20, Math.round(resolvedFontSize * 0.8));
    const paddingY = Math.max(12, Math.round(resolvedFontSize * 0.45));

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) {
        return null;
    }

    context.font = `italic ${resolvedFontSize}px "Times New Roman", Times, serif`;
    const metrics = context.measureText(safe);
    const textWidth = Math.max(metrics.width, resolvedFontSize * 1.6);
    const ascent = Math.max(resolvedFontSize * 0.78, metrics.actualBoundingBoxAscent || 0);
    const descent = Math.max(resolvedFontSize * 0.24, metrics.actualBoundingBoxDescent || 0);
    const width = Math.max(180, Math.ceil(textWidth + paddingX * 2));
    const height = Math.max(80, Math.ceil(ascent + descent + paddingY * 2));

    canvas.width = width;
    canvas.height = height;

    const drawContext = canvas.getContext('2d');
    if (!drawContext) {
        return null;
    }

    drawContext.clearRect(0, 0, width, height);
    drawContext.font = `italic ${resolvedFontSize}px "Times New Roman", Times, serif`;
    drawContext.fillStyle = '#0f172a';
    drawContext.textAlign = 'left';
    drawContext.textBaseline = 'alphabetic';
    drawContext.fillText(safe, paddingX, paddingY + ascent);

    return {
        dataUrl: canvas.toDataURL('image/png'),
        width,
        height,
    };
}

function buildImageSignatureElement(payload: {
    dataUrl: string;
    width: number;
    height: number;
    signatureSource?: ImageElement['signatureSource'];
    typedSignatureMeta?: ImageElement['typedSignatureMeta'];
}): ImageElement {
    const ratio = payload.width > 0 && payload.height > 0 ? payload.width / payload.height : 3;
    const initialW = 0.28;
    const initialH = initialW / Math.max(0.2, ratio);
    return {
        id: crypto.randomUUID(),
        type: 'image',
        x: 0.36,
        y: 0.72,
        w: Math.min(0.5, Math.max(0.08, initialW)),
        h: Math.min(0.35, Math.max(0.04, initialH)),
        opacity: 1,
        dataUrl: payload.dataUrl,
        signatureSource: payload.signatureSource,
        typedSignatureMeta: payload.typedSignatureMeta,
    };
}

export function useStudioEditController(ui: any) {
    const navigate = useNavigate();
    const { runtime } = usePlatform();

    // Store reads
    const documents = useStudioStore((s) => s.documents);
    const selection = useStudioStore((s) => s.selection);
    const activeDocumentId = useStudioStore((s) => s.activeDocumentId);
    const interactionMode = useStudioStore((s) => s.interactionMode);
    const studioViewScale = useStudioStore((s) => s.studioViewScale);
    const studioViewPosition = useStudioStore((s) => s.studioViewPosition);
    const updatePage = useStudioStore((s) => s.updatePage);
    const updateDocument = useStudioStore((s) => s.updateDocument);
    const editSession = useStudioStore((s) => s.editSession);
    const clearEditSession = useStudioStore((s) => s.clearEditSession);
    const updateEditSessionTool = useStudioStore((s) => s.updateEditSessionTool);
    const syncEditSessionTarget = useStudioStore((s) => s.syncEditSessionTarget);
    const setSelection = useStudioStore((s) => s.setSelection);
    const whiteoutColor = useStudioStore((s) => s.whiteoutColor);
    const setWhiteoutColor = useStudioStore((s) => s.setWhiteoutColor);

    const saveUndoStack = useStudioStore((s) => s.saveUndoStack);
    const saveRedoStack = useStudioStore((s) => s.saveRedoStack);
    const pushSaveUndo = useStudioStore((s) => s.pushSaveUndo);
    const popSaveUndo = useStudioStore((s) => s.popSaveUndo);
    const pushSaveRedo = useStudioStore((s) => s.pushSaveRedo);
    const popSaveRedo = useStudioStore((s) => s.popSaveRedo);

    const commandUndoStack = useStudioStore((s) => s.commandUndoStack);
    const commandRedoStack = useStudioStore((s) => s.commandRedoStack);
    const pushCommandUndo = useStudioStore((s) => s.pushCommandUndo);
    const popCommandUndo = useStudioStore((s) => s.popCommandUndo);
    const pushCommandRedo = useStudioStore((s) => s.pushCommandRedo);
    const popCommandRedo = useStudioStore((s) => s.popCommandRedo);
    const createCheckpoint = useHistoryStore((s) => s.createCheckpoint);

    // Local State
    const [tool, setTool] = useState<EditorToolId | null>(editSession?.activeTool ?? null);
    const [textInteractionMode, setTextInteractionMode] = useState<'edit' | 'move'>('edit');
    const [textAddMode, setTextAddMode] = useState(false);
    const [elements, setElements] = useState<EditElement[]>([]);
    const elementsRef = useRef<EditElement[]>([]);
    // Entries and cursor live in one state object: two separate useState values drifted apart when
    // a commit and a tool action pushed in the same tick (the second slice dropped the first entry
    // while the cursor advanced twice), which made the committed text unreachable by undo.
    const [historyState, setHistoryState] = useState<EditHistoryState<EditElement[]>>(() => createEditHistory<EditElement[]>([]));
    const history = historyState.entries;
    const historyIndex = historyState.index;
    const historyStateRef = useRef<EditHistoryState<EditElement[]>>(historyState);
    const draftsRef = useRef(new Map<string, { elements: EditElement[]; historyState: EditHistoryState<EditElement[]> }>());
    const updateHistoryState = useCallback((
        next: EditHistoryState<EditElement[]> | ((prev: EditHistoryState<EditElement[]>) => EditHistoryState<EditElement[]>),
    ) => {
        setHistoryState((prev) => {
            const resolved = typeof next === 'function' ? next(prev) : next;
            historyStateRef.current = resolved;
            return resolved;
        });
    }, []);
    const resetHistory = useCallback(() => {
        const empty = createEditHistory<EditElement[]>([]);
        historyStateRef.current = empty;
        setHistoryState(empty);
    }, []);
    const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [isApplying, setIsApplying] = useState(false);
    const [textEditor, setTextEditor] = useState<TextEditorState | null>(null);
    const [inlineUiState, setInlineUiState] = useState<InlineUiState>('idle');
    const [textLayerSpans, setTextLayerSpans] = useState<TextLayerSpan[]>([]);
    const [isSelectMode, setIsSelectMode] = useState(false);
    const [textSelectionMode, setTextSelectionMode] = useState<'line' | 'word'>('line');
    const [signMode, setSignMode] = useState<'type' | 'draw'>('type');
    const [signTypedValue, setSignTypedValue] = useState('');
    const [signTypedFontSize, setSignTypedFontSize] = useState(30);
    const [signDrawColor, setSignDrawColor] = useState('#111827');
    const [signDrawStrokeWidth, setSignDrawStrokeWidth] = useState(3);
    const [annotateColor, setAnnotateColor] = useState('#fff176');
    const [annotateMode, setAnnotateMode] = useState<'highlight' | 'pen' | 'shapes'>('highlight');
    const [annotateStrokeWidth, setAnnotateStrokeWidth] = useState(5);
    const [shapePreset, setShapePreset] = useState<ShapePreset>('rectangle');
    const [shapeColor, setShapeColor] = useState('#2563eb');
    const [shapeStrokeWidth, setShapeStrokeWidth] = useState(2);
    const [isFormsComposerOpen, setFormsComposerOpen] = useState(false);
    const [textStyle, setTextStyle] = useState<{
        fontFamily: FontFamilyId;
        fontSize: number;
        fontWeight: 'normal' | 'bold';
        fontStyle: 'normal' | 'italic';
        lineHeight: number;
        letterSpacing: number;
        color: string;
        backgroundColor: string;
    }>({
        fontFamily: 'sora',
        fontSize: 18,
        fontWeight: 'normal',
        fontStyle: 'normal',
        lineHeight: 1.2,
        letterSpacing: 0,
        color: '#0f172a',
        backgroundColor: 'transparent'
    });
    const [watermarkOptions, setWatermarkOptions] = useState<{
        text: string;
        color: string;
        fontSize: number;
        fontFamily: FontFamilyId;
        fontWeight: 'normal' | 'bold';
        fontStyle: 'normal' | 'italic';
        opacity: number;
        rotation: number;
        repeatEnabled: boolean;
        repeatCols: number;
        repeatRows: number;
        repeatGapX: number;
        repeatGapY: number;
    }>({
        text: 'CONFIDENTIAL',
        color: '#1e293b',
        fontSize: 30,
        fontFamily: 'sora',
        fontWeight: 'bold',
        fontStyle: 'normal',
        opacity: 0.32,
        rotation: -30,
        repeatEnabled: true,
        repeatCols: 3,
        repeatRows: 4,
        repeatGapX: 0.2,
        repeatGapY: 0.16,
    });
    const [protectOptions, setProtectOptions] = useState<Record<string, unknown>>({
        permissionsOnly: true,
        userPassword: '',
        ownerPassword: '',
        keyLength: 256,
        printing: 'full',
        copying: false,
        modifying: false,
        annotating: false,
        fillingForms: true,
        contentAccessibility: true,
        documentAssembly: false,
    });

    const selectedPages = useMemo(() => buildSelectedPages(documents, selection), [documents, selection]);
    const activeDocument = useMemo(() => documents.find((doc) => doc.id === activeDocumentId) ?? null, [activeDocumentId, documents]);

    const preview = useMemo(() => {
        if (editSession) {
            const sessionDoc = documents.find((doc) => doc.id === editSession.docId);
            const sessionPage = sessionDoc?.pages.find((page) => page.id === editSession.pageId);
            const sessionIndexInDoc = sessionPage ? sessionDoc?.pages.findIndex((page) => page.id === sessionPage.id) ?? -1 : -1;
            if (sessionDoc && sessionPage && sessionIndexInDoc >= 0) {
                return { docId: sessionDoc.id, docName: sessionDoc.name, page: sessionPage, indexInDoc: sessionIndexInDoc };
            }
        }
        if (selectedPages[0]) return selectedPages[0];
        if (activeDocument && activeDocument.pages[0]) {
            return { docId: activeDocument.id, docName: activeDocument.name, page: activeDocument.pages[0], indexInDoc: 0 };
        }
        return null;
    }, [activeDocument, documents, editSession, selectedPages]);

    const editDocument = useMemo(
        () => (preview ? documents.find((doc) => doc.id === preview.docId) ?? null : null),
        [documents, preview],
    );
    const pageCountInDoc = editDocument?.pages.length ?? 0;
    const pageIndexInDoc = preview?.indexInDoc ?? 0;

    const goToPage = useCallback((delta: number) => {
        if (!preview || !editDocument) return;
        const currentIndex = editDocument.pages.findIndex((page) => page.id === preview.page.id);
        if (currentIndex < 0) return;
        const nextIndex = Math.max(0, Math.min(editDocument.pages.length - 1, currentIndex + delta));
        if (nextIndex === currentIndex) return;
        const nextPage = editDocument.pages[nextIndex];
        if (!nextPage) return;

        let hist = historyStateRef.current;
        if (textEditor && textEditor.value !== textEditor.initialValue) {
            hist = pushEditHistory(hist, elementsRef.current);
        }
        if (elementsRef.current.length > 0 || hist.index > 0) {
            draftsRef.current.set(preview.page.id, { elements: elementsRef.current, historyState: hist });
        } else {
            draftsRef.current.delete(preview.page.id);
        }
        const emptyHistory = createEditHistory<EditElement[]>([]);
        elementsRef.current = [];
        setElements([]);
        historyStateRef.current = emptyHistory;
        setHistoryState(emptyHistory);
        setSelectedElementId(null);
        setTextEditor(null);
        setInlineUiState('idle');
        syncEditSessionTarget({
            docId: editDocument.id,
            pageId: nextPage.id,
            pageIndex: nextPage.pageIndex,
            workingFileId: nextPage.fileId,
        });
        setSelection([{ docId: editDocument.id, pageId: nextPage.id }]);
    }, [editDocument, preview, setSelection, syncEditSessionTarget, textEditor]);

    useEffect(() => {
        if (!editSession?.activeTool) return;
        if (editSession.activeTool === 'shapes') {
            setTool('annotate');
            updateEditSessionTool('annotate');
            return;
        }
        if (editSession.activeTool !== tool) setTool(editSession.activeTool);
    }, [editSession?.activeTool, tool, updateEditSessionTool]);

    useEffect(() => {
        if (!preview) return;
        syncEditSessionTarget({
            docId: preview.docId,
            pageId: preview.page.id,
            pageIndex: preview.page.pageIndex,
            workingFileId: preview.page.fileId,
        });
    }, [preview?.docId, preview?.page.fileId, preview?.page.id, preview?.page.pageIndex, syncEditSessionTarget]);

    const [sessionRunId] = useState(() => crypto.randomUUID());

    const selectTool = useCallback((nextTool: StudioEditToolId, method: 'ui' | 'shortcut' = 'ui') => {
        const resolvedTool: StudioEditToolId = nextTool === 'shapes' ? 'annotate' : nextTool;
        setTool(resolvedTool);
        if (resolvedTool !== 'text') {
            setTextAddMode(false);
        }
        updateEditSessionTool(resolvedTool);
        runtime.telemetry.track({ type: 'STUDIO_EDIT_TOOL_SELECTED', runId: sessionRunId, toolId: 'studio.edit', tool: resolvedTool, method });
    }, [updateEditSessionTool, runtime, sessionRunId]);

    const currentPageDirty = elements.length > 0 || historyIndex > 0 || Boolean(textEditor && textEditor.value !== textEditor.initialValue);
    const hasDirtyChanges = currentPageDirty || draftsRef.current.size > 0;

    const setElementsSafe = useCallback((next: EditElement[] | ((prev: EditElement[]) => EditElement[])) => {
        setElements((prev) => {
            const resolved = typeof next === 'function' ? next(prev) : next;
            elementsRef.current = resolved;
            return resolved;
        });
    }, []);

    useEffect(() => {
        elementsRef.current = elements;
    }, [elements]);

    useEffect(() => {
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            if (!hasDirtyChanges) return;
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [hasDirtyChanges]);

    const loadedPageIdRef = useRef<string | null>(null);
    useEffect(() => {
        const pageId = preview?.page.id;
        if (!pageId || loadedPageIdRef.current === pageId) return;
        loadedPageIdRef.current = pageId;
        const draft = draftsRef.current.get(pageId);
        draftsRef.current.delete(pageId);
        const nextElements = draft?.elements ?? [];
        elementsRef.current = nextElements;
        setElementsSafe(nextElements);
        const nextHistory = draft?.historyState ?? createEditHistory<EditElement[]>([]);
        historyStateRef.current = nextHistory;
        setHistoryState(nextHistory);
        setSelectedElementId(null);
        setTextEditor(null);
        setInlineUiState('idle');
        setTextAddMode(false);
        setTextLayerSpans([]);
    }, [preview?.page.id, setElementsSafe]);

    useEffect(() => {
        if (!preview) return;
        const abortController = new AbortController();
        void (async () => {
            try {
                const layer = await requestTextLayerSpans(runtime, preview.page.fileId, preview.page.pageIndex + 1, abortController.signal);
                if (abortController.signal.aborted) return;
                await registerEmbeddedPreviewFonts(layer.fonts);
                if (abortController.signal.aborted) return;
                const spans = dedupeStackedTextLayerSpans(normalizeTextLayerSpans(layer.spans));
                if (abortController.signal.aborted) return;
                setTextLayerSpans(spans);
                if (spans.length === 0) setMessage(ui.noTextLayer);
            } catch (error) {
                if (abortController.signal.aborted) return;
                setTextLayerSpans([]);
                setMessage(ui.noTextLayer);
            }
        })();
        return () => abortController.abort();
    }, [preview?.page.id, preview?.page.fileId, preview?.page.pageIndex, runtime, ui.noTextLayer]);

    const pushHistory = useCallback((next: EditElement[]) => {
        // Atomic on purpose: see edit-history-stack for the double-push regression it prevents.
        updateHistoryState((prev) => pushEditHistory(prev, next));
    }, []);

    const addElement = useCallback((element: EditElement) => {
        const next = [...elementsRef.current, element];
        setElementsSafe(next);
        pushHistory(next);
        setSelectedElementId(element.id);
        setTextEditor(null);
    }, [pushHistory, setElementsSafe]);

    const addImageSignature = useCallback((payload: { dataUrl: string; width: number; height: number }) => {
        const next = buildImageSignatureElement({
            ...payload,
            signatureSource: 'upload',
        });
        addElement(next);
        setTool('sign');
    }, [addElement]);

    const addTypedSignature = useCallback((payload: { value: string; fontSize: number }) => {
        const safe = (payload.value || ui.sign || 'Signature').trim() || 'Signature';
        const rendered = buildTypedSignatureImage(safe, payload.fontSize);
        if (!rendered) {
            return;
        }
        addElement(buildImageSignatureElement({
            ...rendered,
            signatureSource: 'typed',
            typedSignatureMeta: {
                baseFontSize: Math.max(12, Math.min(96, Math.round(payload.fontSize || 30))),
                sourceWidth: rendered.width,
                sourceHeight: rendered.height,
            },
        }));
        setTool('sign');
    }, [addElement, ui.sign]);

    const insertTypedSignature = useCallback(() => {
        addTypedSignature({
            value: signTypedValue || 'Signature',
            fontSize: signTypedFontSize,
        });
    }, [addTypedSignature, signTypedFontSize, signTypedValue]);

    const addFormField = useCallback((type: 'text' | 'multiline' | 'checkbox' | 'radio' | 'dropdown') => {
        const fieldIndex = elementsRef.current.filter(
            (item) => item.type === 'form-field' && item.formType === type,
        ).length + 1;
        const size = type === 'text'
            ? { w: 0.32, h: 0.06 }
            : type === 'multiline'
                ? { w: 0.34, h: 0.24 }
                : type === 'dropdown'
                    ? { w: 0.3, h: 0.07 }
                    : { w: 0.1, h: 0.06 };
        const next: FormFieldElement = {
            id: crypto.randomUUID(),
            type: 'form-field',
            formType: type,
            name: `${type}_field_${fieldIndex}`,
            x: type === 'text' ? 0.34 : type === 'multiline' ? 0.33 : type === 'dropdown' ? 0.34 : 0.4,
            y: 0.74,
            w: size.w,
            h: size.h,
            defaultValue: type === 'checkbox' ? 'Off' : type === 'dropdown' ? 'Option 1' : '',
            options: type === 'dropdown' ? ['Option 1', 'Option 2', 'Option 3'] : undefined,
            required: false,
            fontSize: 12,
            opacity: 1,
        };
        addElement(next);
        setTool('forms');
    }, [addElement]);

    const undo = useCallback(() => {
        const next = undoEditHistory(historyState);
        if (next === historyState) return;
        setElementsSafe(currentEditHistoryEntry(next) ?? []);
        updateHistoryState(next);
        setSelectedElementId(null);
        setTextEditor(null);
    }, [historyState, setElementsSafe]);

    const redo = useCallback(() => {
        const next = redoEditHistory(historyState);
        if (next === historyState) return;
        setElementsSafe(currentEditHistoryEntry(next) ?? []);
        updateHistoryState(next);
        setSelectedElementId(null);
        setTextEditor(null);
    }, [historyState, setElementsSafe]);

    const deleteSelected = useCallback(() => {
        if (!selectedElementId) return;
        const next = elements.filter((item) => item.id !== selectedElementId);
        setElementsSafe(next);
        pushHistory(next);
        setSelectedElementId(null);
        setTextEditor(null);
    }, [elements, pushHistory, selectedElementId, setElementsSafe]);



    const handleElementAction = useCallback((id: string, action: 'delete' | 'duplicate' | 'update', patch?: any) => {
        let changeType: string | undefined;
        if (action === 'delete') {
            const next = elements.filter(el => el.id !== id);
            setElementsSafe(next);
            pushHistory(next);
            setSelectedElementId(null);
        } else if (action === 'duplicate') {
            const el = elements.find(e => e.id === id);
            if (el) {
                const nextX = ('x' in el) ? el.x + 0.02 : 0;
                const nextY = ('y' in el) ? el.y + 0.02 : 0;
                const next = [...elements, { ...el, id: crypto.randomUUID(), ...(('x' in el) ? { x: nextX, y: nextY } : {}) } as EditElement];
                setElementsSafe(next);
                pushHistory(next);
            }
        } else if (action === 'update' && patch) {
            setElementsSafe((prev) => prev.map(el => {
                if (el.id !== id) {
                    return el;
                }
                const nextFontSize = patch.fontSize;
                if (
                    el.type === 'text'
                    && typeof nextFontSize === 'number'
                    && Number.isFinite(nextFontSize)
                    && Number.isFinite(el.fontSize)
                    && el.fontSize > 0
                    && typeof el.ascent === 'number'
                ) {
                    // Keep the top-anchored text growing downward when its size changes; otherwise
                    // the larger glyphs climb out of the block and over the previous line.
                    return { ...el, ...patch, ascent: el.ascent * (nextFontSize / el.fontSize) };
                }
                return { ...el, ...patch };
            }));
            changeType = Object.keys(patch)[0];
        }
        runtime.telemetry.track({ type: 'STUDIO_EDIT_FLOATING_MENU_ACTION', runId: sessionRunId, toolId: 'studio.edit', action, changeType });
    }, [elements, pushHistory, runtime.telemetry, sessionRunId, setElementsSafe]);

    // Text-edit sessions are observed from state transitions instead of threading a telemetry prop
    // through every tool: `textEditor` goes from null to a value when the in-place editor opens and
    // back to null when it is committed.
    const textEditSessionRef = useRef<{
        id: string;
        runId: string;
        initialValue: string;
        mode: 'existing-line' | 'new-box';
    } | null>(null);
    const textEditLatestValueRef = useRef('');

    useEffect(() => {
        const session = textEditSessionRef.current;
        const fileId = preview?.page.fileId ?? '';
        const pageIndex = preview?.page.pageIndex ?? 0;

        if (!textEditor) {
            if (session) {
                const metrics = buildTextEditCommitMetrics({
                    initialValue: session.initialValue,
                    value: textEditLatestValueRef.current,
                });
                runtime.telemetry.track({
                    type: 'STUDIO_TEXT_EDIT_COMMITTED',
                    runId: session.runId,
                    toolId: 'studio.edit.text',
                    fileId,
                    pageIndex,
                    mode: session.mode,
                    ...metrics,
                });
                textEditSessionRef.current = null;
            }
            return;
        }

        if (session && session.id !== textEditor.id) {
            // Jumping straight from one line to another: close the previous session first so it is
            // not silently dropped from the metrics.
            runtime.telemetry.track({
                type: 'STUDIO_TEXT_EDIT_COMMITTED',
                runId: session.runId,
                toolId: 'studio.edit.text',
                fileId,
                pageIndex,
                mode: session.mode,
                ...buildTextEditCommitMetrics({
                    initialValue: session.initialValue,
                    value: textEditLatestValueRef.current,
                }),
            });
            textEditSessionRef.current = null;
        }

        textEditLatestValueRef.current = textEditor.value;
        if (textEditSessionRef.current && textEditSessionRef.current.id === textEditor.id) {
            return;
        }

        const element = elementsRef.current.find((item) => item.id === textEditor.id) as
            | { originalRect?: unknown; sourceFontName?: string }
            | undefined;
        const mode = resolveTextEditMode(element);
        const runId = crypto.randomUUID();
        textEditSessionRef.current = { id: textEditor.id, runId, initialValue: textEditor.initialValue, mode };
        runtime.telemetry.track({
            type: 'STUDIO_TEXT_EDIT_STARTED',
            runId,
            toolId: 'studio.edit.text',
            fileId,
            pageIndex,
            mode,
        });
    }, [textEditor, preview?.page.fileId, preview?.page.pageIndex, runtime.telemetry]);

    const commitTextEditor = useCallback(() => {
        if (!textEditor) return;
        if (textEditor.value !== textEditor.initialValue) pushHistory(elements);
        setInlineUiState(selectedElementId ? 'selected' : 'idle');
        setTextEditor(null);
    }, [elements, pushHistory, selectedElementId, textEditor]);

    useEffect(() => {
        if (!selectedElementId) return;
        const selected = elementsRef.current.find((item): item is WatermarkElement => (
            item.id === selectedElementId && item.type === 'watermark'
        ));
        if (!selected) return;
        setWatermarkOptions({
            text: selected.text,
            color: selected.color,
            fontSize: selected.fontSize,
            fontFamily: selected.fontFamily,
            fontWeight: selected.fontWeight,
            fontStyle: selected.fontStyle,
            opacity: selected.opacity,
            rotation: selected.rotation,
            repeatEnabled: selected.repeatEnabled,
            repeatCols: selected.repeatCols,
            repeatRows: selected.repeatRows,
            repeatGapX: selected.repeatGapX,
            repeatGapY: selected.repeatGapY,
        });
    }, [selectedElementId, elements]);

    const applyChanges = async (): Promise<boolean> => {
        if (!preview) return false;
        const currentPage = preview.page;
        const currentDirty = elementsRef.current.length > 0
            || historyStateRef.current.index > 0
            || Boolean(textEditor && textEditor.value !== textEditor.initialValue);
        if (currentDirty) {
            let hist = historyStateRef.current;
            if (textEditor && textEditor.value !== textEditor.initialValue) {
                hist = pushEditHistory(hist, elementsRef.current);
            }
            draftsRef.current.set(currentPage.id, { elements: elementsRef.current, historyState: hist });
        } else {
            draftsRef.current.delete(currentPage.id);
        }
        const targets: Array<{ docId: string; page: PageItem; elements: EditElement[] }> = [];
        for (const [pageId, draft] of draftsRef.current) {
            let owner: StudioDocument | undefined;
            let page: PageItem | undefined;
            for (const doc of documents) {
                const candidate = doc.pages.find((item) => item.id === pageId);
                if (candidate) {
                    owner = doc;
                    page = candidate;
                    break;
                }
            }
            if (owner && page) {
                targets.push({ docId: owner.id, page, elements: draft.elements });
            } else {
                draftsRef.current.delete(pageId);
            }
        }
        targets.sort((a, b) => a.page.pageIndex - b.page.pageIndex || a.docId.localeCompare(b.docId));
        if (targets.length === 0) return false;
        let overflowCount = 0;
        let failureCount = 0;
        let savedAll = false;
        setIsApplying(true);
        setInlineUiState('saving');
        setMessage(null);
        const runId = crypto.randomUUID();
        try {
            const failureDetails: string[] = [];
            const checkpointEntries: SaveCheckpointEntry[] = [];
            const redactByDoc = new Map<string, StudioRedactVerifyState | null>();
            const savedPageIds = new Set<string>();
            let currentFailed = false;

            for (const target of targets) {
                try {
                    const prevFileId = target.page.fileId;
                    const prevThumbnailUrl = target.page.thumbnailUrl;
                    const command: IWorkerCommand = {
                        id: crypto.randomUUID(),
                        type: 'COMMAND',
                        payload: {
                            type: 'APPLY_STUDIO_TEXT_EDITS',
                            payload: { fileId: target.page.fileId, pageIndex: target.page.pageIndex, elements: target.elements as WorkerStudioEditElement[] },
                        },
                    };
                    const finalEvent = await runtime.workerOrchestrator.dispatch(command);
                    if (finalEvent.payload.type === 'ERROR') {
                        const error = new Error(finalEvent.payload.payload.message) as Error & { code?: string };
                        error.code = finalEvent.payload.payload.code;
                        throw error;
                    }
                    if (finalEvent.payload.type !== 'STUDIO_TEXT_EDITS_APPLIED') throw new Error('Unexpected worker response for studio text edits');
                    if (finalEvent.payload.payload.overflowDetected) overflowCount += 1;
                    if (!finalEvent.payload.payload.trueReplaceApplied && finalEvent.payload.payload.trueReplaceFallbackReason) {
                        runtime.telemetry.track({
                            type: 'STUDIO_EDIT_GUARDRAIL', runId, toolId: 'studio.edit.text', fileId: target.page.fileId, pageIndex: target.page.pageIndex,
                            code: `STUDIO_TRUE_REPLACE_FALLBACK_${finalEvent.payload.payload.trueReplaceFallbackReason}`, message: 'True replace fallback path used',
                        });
                    }
                    // Which face the glyphs ended up in, per run. Without this the twin/CID work is
                    // invisible in production: a successful save looks identical on every path.
                    const fontPaths = finalEvent.payload.payload.fontPaths;
                    if (fontPaths && Object.values(fontPaths).some((count) => count > 0)) {
                        runtime.telemetry.track({
                            type: 'STUDIO_TEXT_EDIT_FONT_PATH',
                            runId,
                            toolId: 'studio.edit.text',
                            fileId: target.page.fileId,
                            pageIndex: target.page.pageIndex,
                            paths: fontPaths,
                        });
                    }
                    const redactPayload = finalEvent.payload.payload.redactVerify;
                    if (redactPayload) {
                        const nextVerify = parseWorkerRedactVerify(redactPayload, runId);
                        trackRedactVerifyTelemetry(runtime.telemetry, nextVerify);
                        redactByDoc.set(
                            target.docId,
                            mergeRedactVerifyStates(redactByDoc.get(target.docId) ?? null, nextVerify),
                        );
                    } else if (!redactByDoc.has(target.docId)) {
                        // No redact ops in this apply — clear any stale verify state.
                        redactByDoc.set(target.docId, null);
                    }
                    const previewPromise = defaultFilePreviewService.getPdfPagePreview(runtime, finalEvent.payload.payload.outputId, target.page.pageIndex + 1, { scale: 2 });
                    const previewData = await Promise.race([previewPromise, new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000))]);
                    const nextThumbnailUrl = previewData?.thumbnailUrl ?? target.page.thumbnailUrl;
                    updatePage(target.docId, target.page.id, { fileId: finalEvent.payload.payload.outputId, pageIndex: target.page.pageIndex, thumbnailUrl: nextThumbnailUrl });
                    checkpointEntries.push({ docId: target.docId, pageId: target.page.id, pageIndex: target.page.pageIndex, prevFileId, prevThumbnailUrl, nextFileId: finalEvent.payload.payload.outputId, nextThumbnailUrl });
                    savedPageIds.add(target.page.id);
                } catch (targetError) {
                    failureCount += 1;
                    if (target.page.id === currentPage.id) currentFailed = true;
                    const details = targetError instanceof Error ? targetError.message : ui.saveFailed;
                    const typed = targetError as { code?: unknown; message?: unknown };
                    const code = typeof typed.code === 'string' ? typed.code : undefined;
                    if (code?.startsWith('STUDIO_EDIT_')) {
                        runtime.telemetry.track({ type: 'STUDIO_EDIT_GUARDRAIL', runId, toolId: 'studio.edit.text', fileId: target.page.fileId, pageIndex: target.page.pageIndex, code, message: typeof typed.message === 'string' ? typed.message : details });
                    }
                    failureDetails.push(details);
                }
            }
            if (failureCount > 0 && failureCount === targets.length) throw new Error(failureDetails[0] ?? ui.saveFailed);

            for (const [docId, verifyState] of redactByDoc) {
                updateDocument(docId, { lastRedactVerify: verifyState ?? undefined });
            }

            for (const pageId of savedPageIds) draftsRef.current.delete(pageId);
            // The current page lives in React state, not in the draft map; a failed save keeps it
            // editable for another attempt.
            draftsRef.current.delete(currentPage.id);
            savedAll = failureCount === 0;
            setInlineUiState(failureCount > 0 ? 'error' : 'saved');
            setTextEditor(null);
            setSelectedElementId(null);
            if (!currentFailed) {
                setElementsSafe([]);
                resetHistory();
            }
            if (checkpointEntries.length > 0) {
                if (USE_COMMAND_PATTERN_FOR_SAVES) {
                    pushCommandUndo({
                        id: crypto.randomUUID(),
                        type: 'APPLY_TEXT_EDITS',
                        timestamp: Date.now(),
                        payload: { entries: checkpointEntries }
                    });
                } else {
                    pushSaveUndo({ entries: checkpointEntries });
                }
            }
            await createCheckpoint(
                runtime.vfs,
                'edit_save',
                targets.length > 1
                    ? `Saved inline edits (${targets.length} pages)`
                    : 'Saved inline edits',
            );

            runtime.telemetry.track({
                type: 'STUDIO_EDIT_SAVE_ACTION', runId, toolId: 'studio.edit.text', action: 'apply', scope: targets.length > 1 ? 'selection' : 'single',
                pagesTotal: targets.length, pagesSucceeded: targets.length - failureCount, pagesFailed: failureCount, overflowCount, message: failureCount > 0 ? ui.partialSaveFailed : ui.changesApplied,
            });

            const verifyFailed = Array.from(redactByDoc.values()).some((state) => state && !state.passed);
            if (targets.length > 1) {
                const baseMessage = `${ui.changesAppliedSelection} ${targets.length}`;
                const overflowMessage = overflowCount > 0 ? ` ${ui.overflowWarning}` : '';
                const partialMessage = failureCount > 0 ? ` ${ui.partialSaveFailed}` : '';
                const verifyMessage = verifyFailed ? ' Redaction checks incomplete — PDF download allowed, certificate only when all pass.' : '';
                setMessage(`${baseMessage}.${overflowMessage}${partialMessage}${verifyMessage}`.trim());
            } else {
                const base = overflowCount > 0 ? `${ui.changesApplied} ${ui.overflowWarning}` : ui.changesApplied;
                setMessage(verifyFailed ? `${base} Redaction checks incomplete — PDF download allowed, certificate only when all pass.` : base);
            }
        } catch (error) {
            setInlineUiState('error');
            const details = error instanceof Error ? error.message : ui.saveFailed;
            const pagesFailed = failureCount > 0 ? failureCount : targets.length;
            const typed = error as { code?: unknown; message?: unknown };
            const code = typeof typed.code === 'string' ? typed.code : undefined;
            if (code?.startsWith('STUDIO_EDIT_')) runtime.telemetry.track({ type: 'STUDIO_EDIT_GUARDRAIL', runId, toolId: 'studio.edit.text', fileId: preview.page.fileId, pageIndex: preview.page.pageIndex, code, message: typeof typed.message === 'string' ? typed.message : details });
            runtime.telemetry.track({ type: 'STUDIO_EDIT_SAVE_ACTION', runId, toolId: 'studio.edit.text', action: 'apply', scope: targets.length > 1 ? 'selection' : 'single', pagesTotal: targets.length, pagesSucceeded: Math.max(0, targets.length - pagesFailed), pagesFailed, overflowCount, message: details });
            setMessage(`${ui.saveFailed}${details ? ` ${details}` : ''}`.trim());
        } finally {
            setIsApplying(false);
        }
        return savedAll;
    };

    const protectAndReturnToStudio = useCallback(async (options: Record<string, unknown>) => {
        const targetDocumentId = activeDocument?.id ?? preview?.docId ?? null;
        const targetDocument = targetDocumentId
            ? documents.find((doc) => doc.id === targetDocumentId) ?? null
            : null;
        const inputIds = Array.from(new Set((targetDocument?.pages ?? []).map((page) => page.fileId)));
        if (inputIds.length === 0) {
            setMessage(ui.saveFailed);
            return;
        }

        setIsApplying(true);
        try {
            const result = await runtime.runner.execute(
                'protect-pdf',
                {
                    inputIds,
                    options: {
                        ...options,
                        studioContext: {
                            mode: 'document',
                            documentId: targetDocumentId,
                            selectedPages: [],
                        },
                    },
                },
                runtime.billing.getContext(),
            );

            if (result.type === 'TOOL_ERROR') {
                if (result.code === PROTECT_INPUT_ALREADY_ENCRYPTED_CODE) {
                    setMessage(PROTECT_ALREADY_ENCRYPTED_MESSAGE);
                    return;
                }
                setMessage(result.message || ui.saveFailed);
                return;
            }
            if (result.type === 'TOOL_ACCESS_DENIED') {
                // The runner has already published the upsell overlay; keep the canvas message human.
                setMessage(ui.proRequired);
                return;
            }

            navigate('/studio', {
                state: {
                    source: 'studio',
                    studioToolResult: {
                        toolId: 'protect-pdf',
                        outputIds: result.outputIds,
                        studioContext: {
                            mode: 'document',
                            documentId: targetDocumentId,
                            selectedPages: [],
                        },
                    },
                    studioReturnContext: {
                        activeDocumentId,
                        selection,
                        interactionMode,
                        viewScale: studioViewScale,
                        viewPosition: studioViewPosition,
                    },
                } satisfies StudioToolRouteState,
            });
        } finally {
            setIsApplying(false);
        }
    }, [
        activeDocument?.id,
        activeDocumentId,
        documents,
        interactionMode,
        navigate,
        preview?.docId,
        runtime.runner,
        selection,
        studioViewPosition,
        studioViewScale,
        ui.saveFailed,
    ]);

    const undoLastSave = useCallback(() => {
        if (USE_COMMAND_PATTERN_FOR_SAVES) {
            const command = popCommandUndo();
            if (!command || isApplying) return;
            const runId = crypto.randomUUID();
            setIsApplying(true);
            try {
                CommandExecutor.undo(command, updatePage);
                pushCommandRedo(command);
                setMessage(ui.saveReverted);
                setInlineUiState('saved');
                runtime.telemetry.track({ type: 'STUDIO_EDIT_SAVE_ACTION', runId, toolId: 'studio.edit.text', action: 'undo', scope: command.payload.entries.length > 1 ? 'selection' : 'single', pagesTotal: command.payload.entries.length, pagesSucceeded: command.payload.entries.length, pagesFailed: 0, message: ui.saveReverted });
            } finally {
                setIsApplying(false);
            }
        } else {
            const checkpoint = popSaveUndo();
            if (!checkpoint || isApplying) return;
            const runId = crypto.randomUUID();
            setIsApplying(true);
            try {
                for (const entry of checkpoint.entries) updatePage(entry.docId, entry.pageId, { fileId: entry.prevFileId, pageIndex: entry.pageIndex, thumbnailUrl: entry.prevThumbnailUrl });
                pushSaveRedo(checkpoint);
                setMessage(ui.saveReverted);
                setInlineUiState('saved');
                runtime.telemetry.track({ type: 'STUDIO_EDIT_SAVE_ACTION', runId, toolId: 'studio.edit.text', action: 'undo', scope: checkpoint.entries.length > 1 ? 'selection' : 'single', pagesTotal: checkpoint.entries.length, pagesSucceeded: checkpoint.entries.length, pagesFailed: 0, message: ui.saveReverted });
            } finally {
                setIsApplying(false);
            }
        }
    }, [popCommandUndo, pushCommandRedo, popSaveUndo, pushSaveRedo, isApplying, runtime, ui.saveReverted, updatePage]);

    const redoLastSave = useCallback(() => {
        if (USE_COMMAND_PATTERN_FOR_SAVES) {
            const command = popCommandRedo();
            if (!command || isApplying) return;
            pushCommandUndo(command);
            const runId = crypto.randomUUID();
            setIsApplying(true);
            try {
                CommandExecutor.execute(command, updatePage);
                setMessage(command.payload.entries.length > 1 ? `${ui.changesAppliedSelection} ${command.payload.entries.length}.` : ui.changesApplied);
                setInlineUiState('saved');
                runtime.telemetry.track({ type: 'STUDIO_EDIT_SAVE_ACTION', runId, toolId: 'studio.edit.text', action: 'redo', scope: command.payload.entries.length > 1 ? 'selection' : 'single', pagesTotal: command.payload.entries.length, pagesSucceeded: command.payload.entries.length, pagesFailed: 0, message: command.payload.entries.length > 1 ? `${ui.changesAppliedSelection} ${command.payload.entries.length}.` : ui.changesApplied });
            } finally {
                setIsApplying(false);
            }
        } else {
            const checkpoint = popSaveRedo();
            if (!checkpoint) return;
            pushSaveUndo(checkpoint);
            const runId = crypto.randomUUID();
            setIsApplying(true);
            try {
                for (const entry of checkpoint.entries) updatePage(entry.docId, entry.pageId, { fileId: entry.nextFileId, pageIndex: entry.pageIndex, thumbnailUrl: entry.nextThumbnailUrl });
                setMessage(checkpoint.entries.length > 1 ? `${ui.changesAppliedSelection} ${checkpoint.entries.length}.` : ui.changesApplied);
                setInlineUiState('saved');
                runtime.telemetry.track({ type: 'STUDIO_EDIT_SAVE_ACTION', runId, toolId: 'studio.edit.text', action: 'redo', scope: checkpoint.entries.length > 1 ? 'selection' : 'single', pagesTotal: checkpoint.entries.length, pagesSucceeded: checkpoint.entries.length, pagesFailed: 0, message: checkpoint.entries.length > 1 ? `${ui.changesAppliedSelection} ${checkpoint.entries.length}.` : ui.changesApplied });
            } finally {
                setIsApplying(false);
            }
        }
    }, [popCommandRedo, pushCommandUndo, popSaveRedo, pushSaveUndo, runtime, ui.changesApplied, ui.changesAppliedSelection, updatePage]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
            if (isTyping) return;

            const key = event.key.toLowerCase();

            if ((event.key === 'Delete' || event.key === 'Backspace') && !textEditor) {
                deleteSelected();
            } else if ((event.ctrlKey || event.metaKey) && key === 'z') {
                event.preventDefault();
                if (event.shiftKey) { redo(); } else { undo(); }
            } else if ((event.ctrlKey || event.metaKey) && key === 's') {
                event.preventDefault();
                if (!isApplying && (historyIndex > 0 || hasDirtyChanges)) {
                    void applyChanges();
                }
            } else if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
                if (key === 'v') {
                    selectTool('text');
                } else if (key === 't') {
                    selectTool('text');
                } else if (key === 'a') {
                    selectTool('annotate');
                } else if (key === 'w') {
                    selectTool('watermark');
                }
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [deleteSelected, redo, undo, applyChanges, isApplying, historyIndex, hasDirtyChanges, textEditor, selectTool]);

    const visibleTextLayerSpans = useMemo(() => {
        if (!isStudioTextEditV2Enabled()) {
            return textLayerSpans;
        }
        return filterTextLayerSpansByEditedElements(textLayerSpans, elements);
    }, [elements, textLayerSpans]);

    return {
        runId: sessionRunId,
        navigate,
        tool, setTool: selectTool,
        elements, setElements: setElementsSafe,
        pushHistory, undo, redo,
        history, historyIndex,
        selectedElementId, setSelectedElementId, handleElementAction,
        message, setMessage,
        isApplying,
        textEditor, setTextEditor, commitTextEditor,
        inlineUiState, setInlineUiState,
        textLayerSpans: visibleTextLayerSpans,
        isSelectMode, setIsSelectMode,
        textSelectionMode, setTextSelectionMode,
        textInteractionMode, setTextInteractionMode,
        textAddMode, setTextAddMode,
        annotateColor, setAnnotateColor,
        annotateMode, setAnnotateMode,
        annotateStrokeWidth, setAnnotateStrokeWidth,
        signMode, setSignMode,
        signTypedValue, setSignTypedValue,
        signTypedFontSize, setSignTypedFontSize,
        signDrawColor, setSignDrawColor,
        signDrawStrokeWidth, setSignDrawStrokeWidth,
        shapePreset, setShapePreset,
        shapeColor, setShapeColor,
        shapeStrokeWidth, setShapeStrokeWidth,
        watermarkOptions, setWatermarkOptions,
        hasDirtyChanges,
        pageCount: pageCountInDoc,
        pageIndex: pageIndexInDoc,
        goToPage,
        applyChanges, undoLastSave, redoLastSave,
        isFormsComposerOpen,
        setFormsComposerOpen,
        whiteoutColor,
        setWhiteoutColor,
        textStyle,
        setTextStyle,
        protectOptions,
        setProtectOptions,
        addTypedSignature,
        addImageSignature,
        insertTypedSignature,
        addFormField,
        protectAndReturnToStudio,
        clearEditSession,
        preview, selectedPages, activeDocument,
        saveUndoStack: USE_COMMAND_PATTERN_FOR_SAVES ? commandUndoStack : saveUndoStack,
        saveRedoStack: USE_COMMAND_PATTERN_FOR_SAVES ? commandRedoStack : saveRedoStack,
    };
}
