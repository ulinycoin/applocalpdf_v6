import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StudioDialog } from './StudioDialog';
import { createPortal } from 'react-dom';
import { flushSync } from 'react-dom';
import { useStudioEditController } from './edit/use-studio-edit-controller';
import { StudioEditToolbar } from './edit/StudioEditToolbar';
import { StudioAnnotateSettingsPanel } from './edit/StudioAnnotateSettingsPanel';
import { StudioFormsQuickBar } from './edit/StudioFormsQuickBar';
import { StudioProtectSettingsPanel } from './edit/StudioProtectSettingsPanel';
import { StudioWatermarkSettingsPanel } from './edit/StudioWatermarkSettingsPanel';
import { StudioWhiteoutSettingsPanel } from './edit/StudioWhiteoutSettingsPanel';
import { StudioTextSettingsPanel } from './edit/StudioTextSettingsPanel';
import { StudioSignSettingsPanel } from './edit/StudioSignSettingsPanel';
import { LinearIcon } from '../icons/linear-icon';
import { getStudioEditMessages } from './studio-edit-i18n';
import { StudioPageEditor, type StudioPageEditorHandle } from './StudioPageEditor';
import { useStudioEditZoom } from './edit/use-studio-edit-zoom';
import { usePlatform } from '../../../app/react/platform-context';
import { getPdfPageSizePt, renderPageTileUrl } from '../../studio/thumbnail/page-tile-cache';
import type { FormFieldElement, WatermarkElement } from './editor-types';
import type { FontFamilyId } from './inline-text-utils';

interface StudioEditWorkspaceProps {
    onClose?: () => void;
}

export function StudioEditWorkspace({ onClose }: StudioEditWorkspaceProps = {}) {
    const ui = useMemo(() => getStudioEditMessages(), []);

    /** Sheet/rail title: the tool the settings belong to. */
    const settingsToolLabel = useMemo<Record<string, string>>(() => ({
        text: ui.text,
        annotate: ui.annotate,
        sign: ui.sign,
        whiteout: ui.whiteout,
        watermark: ui.watermark,
        forms: ui.forms,
        protect: ui.protect,
    }), [ui]);

    const ctrl = useStudioEditController(ui);
    const { runtime } = usePlatform();
    const zoom = useStudioEditZoom(ctrl.runId || 'unknown', 1);
    const imageRef = useRef<HTMLImageElement | null>(null);
    const pageImageCanvasRef = useRef<{ src: string; canvas: HTMLCanvasElement } | null>(null);
    const surfaceRef = useRef<HTMLDivElement | null>(null);
    const editorRef = useRef<StudioPageEditorHandle | null>(null);
    const autoFitPreviewKeyRef = useRef<string | null>(null);
    const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({ width: 620, height: 840 });
    const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
    const [sharpPageUrl, setSharpPageUrl] = useState<string | null>(null);
    const [pageSizePt, setPageSizePt] = useState<{ width: number; height: number } | null>(null);
    const [hasPendingDrawnSignature, setHasPendingDrawnSignature] = useState(false);
    const [hasPendingAnnotatePenDraft, setHasPendingAnnotatePenDraft] = useState(false);
    const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);
    const [isSettingsCollapsed, setIsSettingsCollapsed] = useState(false);
    const hasSidebarSettingsPanel = ctrl.tool !== null
        && ['text', 'forms', 'sign', 'protect', 'watermark', 'whiteout', 'annotate'].includes(ctrl.tool);

    // Switching tools must reveal that tool's settings, even if the previous one
    // was collapsed.
    useEffect(() => {
        setIsSettingsCollapsed(false);
    }, [ctrl.tool]);

    useEffect(() => {
        if (!ctrl.message) {
            return;
        }
        const timeoutId = window.setTimeout(() => {
            ctrl.setMessage(null);
        }, 5000);
        return () => {
            window.clearTimeout(timeoutId);
        };
    }, [ctrl.message, ctrl.setMessage]);

    useEffect(() => {
        if (!ctrl.preview) {
            ctrl.clearEditSession();
            if (onClose) {
                onClose();
            } else {
                ctrl.navigate('/studio');
            }
        }
    }, [ctrl.clearEditSession, ctrl.navigate, ctrl.preview, onClose]);

    /**
     * The canvas grid only keeps a small tile, so the edit surface renders its own sharp page for the
     * device pixels it shows the page at (max 620x840 CSS px) and falls back to the tile until it
     * arrives.
     */
    useEffect(() => {
        const page = ctrl.preview?.page;
        if (!page) {
            setSharpPageUrl(null);
            return;
        }
        let cancelled = false;
        let createdUrl: string | null = null;
        const dpr = typeof window === 'undefined' ? 1 : (window.devicePixelRatio || 1);
        void (async () => {
            try {
                const url = await renderPageTileUrl(runtime, page.fileId, page.pageIndex, 620 * dpr);
                if (cancelled) {
                    URL.revokeObjectURL(url);
                    return;
                }
                createdUrl = url;
                setSharpPageUrl(url);
            } catch {
                // Keep the grid tile as the background.
            }
        })();
        return () => {
            cancelled = true;
            if (createdUrl) {
                URL.revokeObjectURL(createdUrl);
            }
        };
    }, [ctrl.preview?.page.fileId, ctrl.preview?.page.pageIndex, runtime]);

    const tileUrl = ctrl.preview?.page.thumbnailUrl ?? null;
    const pageImageSrc = sharpPageUrl ?? tileUrl;

    useEffect(() => {
        const page = ctrl.preview?.page;
        if (!page) {
            setPageSizePt(null);
            return;
        }
        let cancelled = false;
        void getPdfPageSizePt(runtime, page.fileId, page.pageIndex)
            .then((size) => {
                if (!cancelled) setPageSizePt(size);
            })
            .catch(() => {
                if (!cancelled) setPageSizePt(null);
            });
        return () => {
            cancelled = true;
        };
    }, [ctrl.preview?.page.fileId, ctrl.preview?.page.pageIndex, runtime]);

    /**
     * Reads the rendered page colour under a ratio point. The cover that hides original glyphs should
     * match the page, otherwise an overlay edit on a coloured background paints a white patch (and a
     * white source text becomes invisible). The canvas is cached per image URL; the page image is a
     * blob URL, so drawing it is not tainted.
     */
    const samplePageBackground = useCallback((xRatio: number, yRatio: number): string | null => {
        const image = imageRef.current;
        if (!image || !image.complete || image.naturalWidth === 0 || !pageImageSrc) {
            return null;
        }
        let cached = pageImageCanvasRef.current;
        if (!cached || cached.src !== pageImageSrc) {
            const canvas = document.createElement('canvas');
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const context = canvas.getContext('2d', { willReadFrequently: true });
            if (!context) {
                return null;
            }
            try {
                context.drawImage(image, 0, 0, canvas.width, canvas.height);
            } catch {
                return null;
            }
            cached = { src: pageImageSrc, canvas };
            pageImageCanvasRef.current = cached;
        }
        const context = cached.canvas.getContext('2d', { willReadFrequently: true });
        if (!context) {
            return null;
        }
        const x = Math.min(Math.max(Math.round(xRatio * cached.canvas.width), 0), cached.canvas.width - 1);
        const y = Math.min(Math.max(Math.round(yRatio * cached.canvas.height), 0), cached.canvas.height - 1);
        const pixel = context.getImageData(x, y, 1, 1).data;
        if (pixel[3] === 0) {
            return null;
        }
        return `#${[pixel[0], pixel[1], pixel[2]].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
    }, [pageImageSrc]);

    useEffect(() => {
        const url = pageImageSrc;
        if (!url) {
            setCanvasSize({ width: 620, height: 840 });
            return;
        }
        const img = new Image();
        img.onload = () => {
            const naturalWidth = img.naturalWidth || 620;
            const naturalHeight = img.naturalHeight || 840;
            const maxWidth = 620;
            const maxHeight = 840;
            const scale = Math.min(maxWidth / naturalWidth, maxHeight / naturalHeight);
            const width = Math.max(240, Math.round(naturalWidth * scale));
            const height = Math.max(320, Math.round(naturalHeight * scale));
            setCanvasSize({ width, height });
        };
        img.onerror = () => {
            setCanvasSize({ width: 620, height: 840 });
        };
        img.src = url;
    }, [pageImageSrc]);

    useEffect(() => {
        const element = zoom.containerRef.current;
        if (!element) {
            return;
        }
        const update = () => {
            setViewportSize({ width: element.clientWidth, height: element.clientHeight });
        };
        update();
        if (typeof ResizeObserver === 'undefined') {
            return;
        }
        const observer = new ResizeObserver(update);
        observer.observe(element);
        return () => { observer.disconnect(); };
    }, [zoom.containerRef]);

    useEffect(() => {
        const previewId = ctrl.preview?.page.id;
        if (!previewId) {
            autoFitPreviewKeyRef.current = null;
            return;
        }
        const autoFitKey = `${previewId}:${canvasSize.width}`;
        if (autoFitPreviewKeyRef.current === autoFitKey) {
            return;
        }
        let frameId = window.requestAnimationFrame(() => {
            zoom.fitToWidth(canvasSize.width);
            autoFitPreviewKeyRef.current = autoFitKey;
        });
        return () => {
            window.cancelAnimationFrame(frameId);
        };
    }, [canvasSize.width, ctrl.preview?.page.id, zoom]);

    const selectedFormField = ctrl.selectedElementId
        ? ctrl.elements.find(
            (element): element is FormFieldElement => element.id === ctrl.selectedElementId && element.type === 'form-field',
        ) ?? null
        : null;

    const updateSelectedFormField = (patch: Partial<FormFieldElement>) => {
        if (!selectedFormField) return;
        const next = ctrl.elements.map((element) => (
            element.id === selectedFormField.id && element.type === 'form-field'
                ? { ...element, ...patch }
                : element
        ));
        ctrl.setElements(next);
        ctrl.pushHistory(next);
    };

    const protectPermissionsOnly = ctrl.protectOptions?.permissionsOnly === true;
    const protectUserPassword = typeof ctrl.protectOptions?.userPassword === 'string'
        ? ctrl.protectOptions.userPassword
        : '';

    const selectedWatermark = ctrl.selectedElementId
        ? ctrl.elements.find(
            (element): element is WatermarkElement => element.id === ctrl.selectedElementId && element.type === 'watermark',
        ) ?? null
        : null;

    const handleWatermarkOptionsChange = (next: typeof ctrl.watermarkOptions) => {
        ctrl.setWatermarkOptions(next);
        if (!selectedWatermark) return;
        const patched = ctrl.elements.map((element) => (
            element.id === selectedWatermark.id && element.type === 'watermark'
                ? { ...element, ...next }
                : element
        ));
        ctrl.setElements(patched);
        ctrl.pushHistory(patched);
    };

    const selectedImageElement = ctrl.selectedElementId
        ? ctrl.elements.find(e => e.id === ctrl.selectedElementId && e.type === 'image') as import('./editor-types').ImageElement | undefined
        : undefined;
    const selectedTypedSignature = selectedImageElement?.signatureSource === 'typed' && selectedImageElement.typedSignatureMeta
        ? selectedImageElement
        : undefined;

    const hasPendingChanges = ctrl.historyIndex > 0 || ctrl.hasDirtyChanges || hasPendingDrawnSignature || hasPendingAnnotatePenDraft;

    const commitPendingSignIfNeeded = useCallback(() => {
        if (ctrl.tool === 'sign' && ctrl.signMode === 'draw') {
            flushSync(() => {
                editorRef.current?.commitPendingSignDraft();
            });
        }
    }, [ctrl.signMode, ctrl.tool]);

    const commitPendingAnnotatePenIfNeeded = useCallback(() => {
        if (ctrl.tool === 'annotate' && ctrl.annotateMode === 'pen') {
            flushSync(() => {
                editorRef.current?.commitPendingAnnotatePenDraft();
            });
        }
    }, [ctrl.annotateMode, ctrl.tool]);

    const handleSave = useCallback(() => {
        commitPendingSignIfNeeded();
        commitPendingAnnotatePenIfNeeded();
        void ctrl.applyChanges();
    }, [commitPendingAnnotatePenIfNeeded, commitPendingSignIfNeeded, ctrl.applyChanges]);

    const closeEditor = useCallback(() => {
        ctrl.clearEditSession();
        if (onClose) {
            onClose();
        } else {
            ctrl.navigate('/studio');
        }
    }, [ctrl, onClose]);

    // One button for the common end of an edit: apply what is pending and return to the canvas,
    // instead of Save plus a separate Back click. Save itself still keeps the editor open for
    // another change on the same page.
    const handleSaveAndClose = useCallback(async () => {
        commitPendingSignIfNeeded();
        commitPendingAnnotatePenIfNeeded();
        if (hasPendingChanges || ctrl.hasDirtyChanges) {
            const saved = await ctrl.applyChanges();
            if (!saved) {
                return;
            }
        }
        closeEditor();
    }, [closeEditor, commitPendingAnnotatePenIfNeeded, commitPendingSignIfNeeded, ctrl, hasPendingChanges]);

    const handlePageStep = useCallback((delta: number) => {
        commitPendingSignIfNeeded();
        commitPendingAnnotatePenIfNeeded();
        ctrl.goToPage(delta);
        editorRef.current?.clearPendingSignDraft();
        editorRef.current?.clearPendingAnnotatePenDraft();
        setHasPendingDrawnSignature(false);
        setHasPendingAnnotatePenDraft(false);
    }, [commitPendingAnnotatePenIfNeeded, commitPendingSignIfNeeded, ctrl.goToPage]);

    const handleBackToCanvas = useCallback(() => {
        if (ctrl.hasDirtyChanges) {
            setPendingDiscard(() => () => {
                ctrl.clearEditSession();
                if (onClose) { onClose(); } else { ctrl.navigate('/studio'); }
            });
            return;
        }
        ctrl.clearEditSession();
        if (onClose) {
            onClose();
        } else {
            ctrl.navigate('/studio');
        }
    }, [ctrl, onClose, ui.unsavedConfirm]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const key = event.key.toLowerCase();
            if (!(event.ctrlKey || event.metaKey) || key !== 's') {
                return;
            }
            if (ctrl.tool === 'protect' || ctrl.isApplying || !hasPendingChanges) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            handleSave();
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [ctrl.isApplying, ctrl.tool, handleSave, hasPendingChanges]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'PageUp' && event.key !== 'PageDown') return;
            const target = event.target as HTMLElement | null;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
            if (ctrl.pageCount <= 1 || ctrl.tool === 'protect' || ctrl.isApplying || ctrl.textEditor) return;
            event.preventDefault();
            handlePageStep(event.key === 'PageDown' ? 1 : -1);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [ctrl.pageCount, ctrl.tool, ctrl.isApplying, ctrl.textEditor, handlePageStep]);

    useEffect(() => {
        if (ctrl.tool !== 'sign' || ctrl.signMode !== 'type' || !selectedTypedSignature?.typedSignatureMeta) {
            return;
        }
        const meta = selectedTypedSignature.typedSignatureMeta;
        const widthScale = selectedTypedSignature.w / Math.max(0.0001, 0.28);
        const nextSize = Math.max(12, Math.min(96, Math.round(meta.baseFontSize * widthScale)));
        if (nextSize !== ctrl.signTypedFontSize) {
            ctrl.setSignTypedFontSize(nextSize);
        }
    }, [ctrl, selectedTypedSignature]);

    if (!ctrl.preview) {
        return null;
    }

    // Calculation for canvas wrapper sizing
    const scaledWidth = canvasSize.width * zoom.zoomLevel;
    const scaledHeight = canvasSize.height * zoom.zoomLevel;
    const canvasPadding = 40;
    /**
     * The stage must fill the visible area, not the unscaled page: using
     * `max(page, scaled)` kept an 840px-tall stage while the page rendered at
     * 47%, so the page was vertically centred inside it and a phone opened the
     * editor on ~250px of blank space above the document. Padding belongs to the
     * content size, so a page smaller than the viewport yields a stage exactly
     * the size of the viewport and no dead scroll range.
     */
    const stageWidth = Math.max(scaledWidth + canvasPadding * 2, viewportSize.width);
    const stageHeight = Math.max(scaledHeight + canvasPadding * 2, viewportSize.height);
    const selectedTextElement = ctrl.selectedElementId
        ? ctrl.elements.find(e => e.id === ctrl.selectedElementId && e.type === 'text') as import('./editor-types').TextElement | undefined
        : undefined;

    const selectedRectElement = ctrl.selectedElementId
        ? ctrl.elements.find(e => e.id === ctrl.selectedElementId && e.type === 'rect') as import('./editor-types').RectElement | undefined
        : undefined;

    const selectedStrokeElement = ctrl.selectedElementId
        ? ctrl.elements.find(e => e.id === ctrl.selectedElementId && e.type === 'stroke') as import('./editor-types').StrokeElement | undefined
        : undefined;

    const topSettingsPanel = ctrl.tool === 'text'
        ? (
            <StudioTextSettingsPanel
                title={ui.text}
                addTextBoxLabel={ui.addTextBox}
                addTextBoxActiveLabel={ui.addTextBoxActive}
                textAddMode={ctrl.textAddMode}
                onToggleTextAddMode={() => ctrl.setTextAddMode(!ctrl.textAddMode)}
                fontFamilyLabel={ui.textFontFamily}
                fontSizeLabel={ui.textFontSize}
                textColorLabel={ui.textColor}
                bgColorLabel={ui.textBackgroundColor}
                fontFamily={selectedTextElement?.fontFamily ?? ctrl.textStyle.fontFamily}
                fontSize={selectedTextElement?.fontSize ?? ctrl.textStyle.fontSize}
                fontWeight={selectedTextElement?.fontWeight ?? ctrl.textStyle.fontWeight}
                fontStyle={selectedTextElement?.fontStyle ?? ctrl.textStyle.fontStyle}
                lineHeight={selectedTextElement?.lineHeight ?? ctrl.textStyle.lineHeight}
                letterSpacing={selectedTextElement?.letterSpacing ?? ctrl.textStyle.letterSpacing}
                color={selectedTextElement?.color ?? ctrl.textStyle.color}
                backgroundColor={(() => {
                    const bgId = `${ctrl.selectedElementId}_bg`;
                    const bg = ctrl.elements.find(e => e.id === bgId && e.type === 'rect') as import('./editor-types').RectElement | undefined;
                    return bg?.fill ?? ctrl.textStyle.backgroundColor;
                })()}
                sourceFontNote={selectedTextElement?.sourceFontUnresolved ? ui.substitutedFont : undefined}
                onStyleChange={(patch) => {
                    if (ctrl.selectedElementId) {
                        // Mark a colour the user actually picked: source runs keep their own colour
                        // until then, instead of being repainted with the panel's default swatch.
                        ctrl.handleElementAction(ctrl.selectedElementId, 'update', (
                            patch.color !== undefined ? { ...patch, colorUserSet: true } : patch
                        ));
                        if (patch.backgroundColor !== undefined) {
                            const newFill = String(patch.backgroundColor);
                            const textId = ctrl.selectedElementId;
                            const bgId = `${textId}_bg`;
                            const textEl = ctrl.elements.find((e) => e.id === textId && e.type === 'text') as import('./editor-types').TextElement | undefined;
                            const hasBg = ctrl.elements.some((e) => e.id === bgId && e.type === 'rect');
                            const opaque = newFill.trim() !== '' && newFill !== 'transparent' && newFill !== 'none';

                            if (!opaque) {
                                if (hasBg) {
                                    ctrl.setElements(ctrl.elements.filter((e) => e.id !== bgId));
                                }
                            } else if (hasBg) {
                                ctrl.setElements(ctrl.elements.map((e) => (
                                  e.id === bgId && e.type === 'rect' ? { ...e, fill: newFill } : e
                                )));
                            } else if (textEl) {
                                const padX = Math.min(0.0025, Math.max(0.0008, textEl.w * 0.03));
                                const padY = Math.min(0.0009, Math.max(0.0003, textEl.h * 0.04));
                                ctrl.setElements([
                                  ...ctrl.elements,
                                  {
                                    id: bgId,
                                    type: 'rect' as const,
                                    x: Math.max(0, textEl.x - padX),
                                    y: Math.max(0, textEl.y - padY),
                                    w: textEl.w + padX * 2,
                                    h: textEl.h + padY * 2,
                                    fill: newFill,
                                    stroke: 'transparent',
                                    strokeWidth: 0,
                                    opacity: 1,
                                  },
                                ]);
                            }
                        }
                    } else {
                        ctrl.setTextStyle({ ...ctrl.textStyle, ...patch });
                    }
                }}
                onDelete={ctrl.selectedElementId ? () => {
                    const bgId = `${ctrl.selectedElementId}_bg`;
                    const hasBg = ctrl.elements.some(e => e.id === bgId);
                    if (hasBg) {
                        const next = ctrl.elements.filter(e => e.id !== ctrl.selectedElementId && e.id !== bgId);
                        ctrl.setElements(next);
                        ctrl.pushHistory(next);
                        ctrl.setSelectedElementId(null);
                    } else {
                        ctrl.handleElementAction(ctrl.selectedElementId!, 'delete');
                    }
                } : undefined}
                onDuplicate={ctrl.selectedElementId ? () => {
                    const original = ctrl.elements.find(e => e.id === ctrl.selectedElementId);
                    if (!original) return;
                    const newId = crypto.randomUUID();
                    const x = 'x' in original ? original.x + 0.05 : 0.05;
                    const y = 'y' in original ? original.y + 0.05 : 0.05;
                    const next = [...ctrl.elements, { ...original, id: newId, x, y } as any];
                    ctrl.setElements(next);
                    ctrl.pushHistory(next);
                    ctrl.setSelectedElementId(newId);
                } : undefined}
            />
        )
        : ctrl.tool === 'forms'
            ? (
                <StudioFormsQuickBar
                    onAddField={ctrl.addFormField}
                    selectedField={selectedFormField}
                    onUpdateSelectedField={updateSelectedFormField}
                    canvasWidth={canvasSize.width}
                    canvasHeight={canvasSize.height}
                    onDelete={ctrl.selectedElementId ? () => ctrl.handleElementAction(ctrl.selectedElementId!, 'delete') : undefined}
                    onDuplicate={ctrl.selectedElementId ? () => ctrl.handleElementAction(ctrl.selectedElementId!, 'duplicate') : undefined}
                />
            )
            : ctrl.tool === 'sign'
                ? (
                    <StudioSignSettingsPanel
                        title={ui.sign}
                        mode={ctrl.signMode}
                        typedValue={ctrl.signTypedValue}
                        typedFontSize={ctrl.signTypedFontSize}
                        drawColor={ctrl.signDrawColor}
                        drawStrokeWidth={ctrl.signDrawStrokeWidth}
                        onModeChange={ctrl.setSignMode}
                        onTypedValueChange={ctrl.setSignTypedValue}
                        onTypedFontSizeChange={(next) => {
                            const normalized = Math.max(12, Math.min(96, Math.round(next || 30)));
                            if (ctrl.signMode === 'type' && selectedTypedSignature?.typedSignatureMeta) {
                                const prevSize = Math.max(12, Math.min(96, Math.round(ctrl.signTypedFontSize || 30)));
                                const scale = normalized / prevSize;
                                const aspect = Math.max(0.05, selectedTypedSignature.w / Math.max(0.01, selectedTypedSignature.h));
                                const maxW = Math.max(0.04, 1 - selectedTypedSignature.x);
                                const maxH = Math.max(0.02, 1 - selectedTypedSignature.y);

                                let nextW = Math.max(0.04, selectedTypedSignature.w * scale);
                                let nextH = nextW / aspect;

                                if (nextH > maxH) {
                                    nextH = maxH;
                                    nextW = nextH * aspect;
                                }
                                if (nextW > maxW) {
                                    nextW = maxW;
                                    nextH = nextW / aspect;
                                }
                                if (nextH < 0.02) {
                                    nextH = 0.02;
                                    nextW = nextH * aspect;
                                }
                                if (nextW < 0.04) {
                                    nextW = 0.04;
                                    nextH = nextW / aspect;
                                }

                                ctrl.handleElementAction(selectedTypedSignature.id, 'update', { w: nextW, h: nextH });
                            }
                            ctrl.setSignTypedFontSize(normalized);
                        }}
                        onDrawColorChange={ctrl.setSignDrawColor}
                        onDrawStrokeWidthChange={ctrl.setSignDrawStrokeWidth}
                        onInsertTyped={ctrl.insertTypedSignature}
                        onInsertDrawn={() => {
                            commitPendingSignIfNeeded();
                        }}
                        onClearDrawn={() => {
                            editorRef.current?.clearPendingSignDraft();
                        }}
                        onUploadImage={ctrl.addImageSignature}
                        hasPendingDrawnSignature={hasPendingDrawnSignature}
                        onDelete={ctrl.selectedElementId ? () => ctrl.handleElementAction(ctrl.selectedElementId!, 'delete') : undefined}
                        onDuplicate={ctrl.selectedElementId ? () => ctrl.handleElementAction(ctrl.selectedElementId!, 'duplicate') : undefined}
                    />
                )
            : ctrl.tool === 'protect'
                ? (
                    <StudioProtectSettingsPanel
                        ui={ui}
                        onOptionsChange={ctrl.setProtectOptions}
                    />
                )
                : ctrl.tool === 'watermark'
                    ? (
                        <StudioWatermarkSettingsPanel
                            options={ctrl.watermarkOptions}
                            onOptionsChange={handleWatermarkOptionsChange}
                        />
                    )
                    : ctrl.tool === 'whiteout'
                        ? (
                            <StudioWhiteoutSettingsPanel
                                title={ui.whiteout}
                                customColorLabel={ui.whiteoutCustomColor}
                                color={selectedRectElement?.fill ?? ctrl.whiteoutColor}
                                onColorChange={(next) => {
                                    if (selectedRectElement) {
                                        ctrl.handleElementAction(selectedRectElement.id, 'update', { fill: next });
                                    } else {
                                        ctrl.setWhiteoutColor(next);
                                    }
                                }}
                                onDelete={ctrl.selectedElementId ? () => ctrl.handleElementAction(ctrl.selectedElementId!, 'delete') : undefined}
                                onDuplicate={ctrl.selectedElementId ? () => ctrl.handleElementAction(ctrl.selectedElementId!, 'duplicate') : undefined}
                            />
                        )
                        : ctrl.tool === 'annotate'
                            ? (
                                <StudioAnnotateSettingsPanel
                                    title={ui.annotate}
                                    highlightLabel={ui.annotateHighlight}
                                    markerLabel={ui.annotateMarker}
                                    penLabel={ui.annotatePen}
                                    shapesLabel={ui.shapes}
                                    shapeLabel={ui.shapeRectangle}
                                    lineLabel={ui.shapeLine}
                                    arrowLabel={ui.shapeArrow}
                                    shapeThicknessLabel={ui.shapeThickness}
                                    penSizeLabel={ui.annotatePenSize}
                                    customColorLabel={ui.annotateCustomColor}
                                    color={(() => {
                                        if (selectedRectElement) return selectedRectElement.fill || selectedRectElement.stroke;
                                        if (selectedStrokeElement) return selectedStrokeElement.color;
                                        return ctrl.annotateMode === 'shapes' ? ctrl.shapeColor : ctrl.annotateColor;
                                    })()}
                                    mode={ctrl.annotateMode}
                                    shapePreset={ctrl.shapePreset}
                                    strokeWidth={(() => {
                                        if (selectedRectElement) return selectedRectElement.strokeWidth;
                                        if (selectedStrokeElement) return selectedStrokeElement.width;
                                        return ctrl.annotateMode === 'shapes' ? ctrl.shapeStrokeWidth : ctrl.annotateStrokeWidth;
                                    })()}
                                    onColorChange={(next) => {
                                        if (selectedRectElement) {
                                            ctrl.handleElementAction(selectedRectElement.id, 'update', { fill: selectedRectElement.fill !== 'transparent' ? next : 'transparent', stroke: selectedRectElement.stroke !== 'transparent' ? next : 'transparent' });
                                            return;
                                        }
                                        if (selectedStrokeElement) {
                                            ctrl.handleElementAction(selectedStrokeElement.id, 'update', { color: next });
                                            return;
                                        }
                                        if (ctrl.annotateMode === 'shapes') {
                                            ctrl.setShapeColor(next);
                                            return;
                                        }
                                        ctrl.setAnnotateColor(next);
                                    }}
                                    onModeChange={ctrl.setAnnotateMode}
                                    onShapePresetChange={ctrl.setShapePreset}
                                    onStrokeWidthChange={(next) => {
                                        if (selectedRectElement) {
                                            ctrl.handleElementAction(selectedRectElement.id, 'update', { strokeWidth: next });
                                            return;
                                        }
                                        if (selectedStrokeElement) {
                                            ctrl.handleElementAction(selectedStrokeElement.id, 'update', { width: next });
                                            return;
                                        }
                                        if (ctrl.annotateMode === 'shapes') {
                                            ctrl.setShapeStrokeWidth(next);
                                            return;
                                        }
                                        ctrl.setAnnotateStrokeWidth(next);
                                    }}
                                    onInsertPen={() => {
                                        commitPendingAnnotatePenIfNeeded();
                                    }}
                                    onClearPen={() => {
                                        editorRef.current?.clearPendingAnnotatePenDraft();
                                    }}
                                    hasPendingPenDraft={hasPendingAnnotatePenDraft}
                                    onDelete={ctrl.selectedElementId ? () => ctrl.handleElementAction(ctrl.selectedElementId!, 'delete') : undefined}
                                    onDuplicate={ctrl.selectedElementId ? () => ctrl.handleElementAction(ctrl.selectedElementId!, 'duplicate') : undefined}
                                />
                            )
                            : null;

    return (
        <>
        <section className="studio-edit-shell" translate="no" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            {/* Header Area */}
            <div className="studio-edit-meta">
                <button type="button" className="studio-edit-back-btn" onClick={handleBackToCanvas} title={ui.backToCanvas}>
                    <LinearIcon name="chevron-left" size={16} />
                    <span>{ui.backToCanvas}</span>
                </button>

                <span className="studio-viewport-bar-divider" />

                <button type="button" data-testid="studio-edit-undo-btn" className="studio-edit-btn-cancel" onClick={ctrl.undo} disabled={ctrl.isApplying || ctrl.historyIndex <= 0} title={ui.undo} style={{ padding: '4px 8px' }}>
                    {ui.undo}
                </button>
                <button type="button" data-testid="studio-edit-redo-btn" className="studio-edit-btn-cancel" onClick={ctrl.redo} disabled={ctrl.isApplying || ctrl.historyIndex >= ctrl.history.length - 1} title={ui.redo} style={{ padding: '4px 8px' }}>
                    {ui.redo}
                </button>

                <span className="studio-viewport-bar-divider" />
                <span className="studio-edit-page-badge">{ctrl.preview.docName}</span>

                {ctrl.pageCount > 1 && ctrl.tool !== 'protect' && (
                    <div className="studio-edit-page-nav" data-testid="studio-edit-page-nav">
                        <button
                            type="button"
                            data-testid="studio-edit-prev-page"
                            className="studio-edit-page-nav-btn"
                            onClick={() => handlePageStep(-1)}
                            disabled={ctrl.pageIndex <= 0 || ctrl.isApplying}
                            aria-label={ui.previousPage}
                            title={ui.previousPage}
                        >
                            <LinearIcon name="chevron-left" size={14} />
                        </button>
                        <span className="studio-edit-page-nav-label" data-testid="studio-edit-page-indicator">
                            {ui.page} {ctrl.pageIndex + 1} / {ctrl.pageCount}
                        </span>
                        <button
                            type="button"
                            data-testid="studio-edit-next-page"
                            className="studio-edit-page-nav-btn"
                            onClick={() => handlePageStep(1)}
                            disabled={ctrl.pageIndex >= ctrl.pageCount - 1 || ctrl.isApplying}
                            aria-label={ui.nextPage}
                            title={ui.nextPage}
                        >
                            <LinearIcon name="chevron-right" size={14} />
                        </button>
                    </div>
                )}

                <div className="studio-edit-meta-spacer" style={{ flex: 1 }} />

                <div className="studio-edit-zoom-cluster" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <button type="button" className="studio-floating-btn" onClick={() => zoom.zoomOut()} title="Zoom Out"><LinearIcon name="minus" size={13} /></button>
                    <span style={{ fontSize: 12, minWidth: 40, textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>{Math.round(zoom.zoomLevel * 100)}%</span>
                    <button type="button" className="studio-floating-btn" onClick={() => zoom.zoomIn()} title="Zoom In"><LinearIcon name="plus" size={13} /></button>
                    <span className="studio-viewport-bar-divider" />
                    <button type="button" className="studio-floating-btn" style={{ padding: '0 8px', width: 'auto' }} onClick={() => zoom.zoomToHundred()} title="100%">1:1</button>
                    <button type="button" className="studio-floating-btn" onClick={() => zoom.fitToPage(canvasSize.width, canvasSize.height)} title="Fit to Page"><LinearIcon name="maximize" size={13} /></button>
                    <button type="button" className="studio-floating-btn" onClick={() => zoom.fitToWidth(canvasSize.width)} title="Fit to Width"><LinearIcon name="move-horizontal" size={13} /></button>
                </div>

                {ctrl.saveUndoStack.length > 0 && (
                    <>
                        <span className="studio-viewport-bar-divider" />
                        <button type="button" className="studio-edit-btn-cancel" onClick={ctrl.undoLastSave} disabled={ctrl.isApplying} aria-label={ui.undoSave} style={{ padding: '4px 10px' }}>
                            {ui.undoSave}
                        </button>
                    </>
                )}
                {ctrl.saveRedoStack.length > 0 && (
                    <button type="button" className="studio-edit-btn-cancel" onClick={ctrl.redoLastSave} disabled={ctrl.isApplying} aria-label={ui.redoSave} style={{ padding: '4px 10px' }}>
                        {ui.redoSave}
                    </button>
                )}
            </div>
            {/* Main Workspace Area (Tools + Canvas) */}
            <div
                className="studio-edit-workspace-body"
                style={{
                    ['--studio-edit-workspace-columns' as string]: hasSidebarSettingsPanel
                        ? '88px 340px minmax(0, 1fr)'
                        : '88px minmax(0, 1fr)',
                }}
            >
                <div className="studio-edit-tool-rail">
                    <StudioEditToolbar
                        ui={ui}
                        tool={ctrl.tool}
                        textInteractionMode={ctrl.textInteractionMode}
                        onSelectTool={ctrl.setTool}
                        onToggleTextInteractionMode={() => {
                            ctrl.setTextInteractionMode(ctrl.textInteractionMode === 'move' ? 'edit' : 'move');
                        }}
                    />
                </div>

                {topSettingsPanel && (
                    <div className={`studio-edit-settings-rail${isSettingsCollapsed ? ' studio-edit-settings-rail--collapsed' : ''}`}>
                        {/* On phones the rail is a floating sheet over the canvas; this
                            handle collapses it so the document can be seen in full.
                            Hidden above the mobile breakpoint. */}
                        <button
                            type="button"
                            className="studio-edit-settings-handle"
                            aria-expanded={!isSettingsCollapsed}
                            onClick={() => { setIsSettingsCollapsed((value) => !value); }}
                        >
                            <span className="studio-edit-settings-handle-grip" aria-hidden="true" />
                            <span className="studio-edit-settings-handle-row">
                                <span className="studio-edit-settings-handle-label">
                                    {settingsToolLabel[ctrl.tool ?? ''] ?? ui.text}
                                </span>
                                <LinearIcon name={isSettingsCollapsed ? 'chevron-up' : 'chevron-down'} size={16} />
                            </span>
                        </button>
                        <div className="studio-edit-settings-body">
                            {topSettingsPanel}
                        </div>
                    </div>
                )}

                <div className="studio-edit-canvas-stage" style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
                    <div
                        ref={zoom.containerRef}
                        className="studio-edit-canvas-wrap custom-scrollbar"
                        style={{ flex: 1, overflow: 'auto', width: '100%', display: 'flex', justifyContent: 'center' }}
                    >
                        <div style={{
                            width: stageWidth,
                            height: stageHeight,
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center',
                            flexShrink: 0,
                        }}>
                            <div
                                ref={surfaceRef}
                                className="studio-edit-canvas-surface"
                                style={{
                                    width: canvasSize.width,
                                    height: canvasSize.height,
                                    position: 'relative',
                                    transform: `scale(${zoom.zoomLevel})`,
                                    transformOrigin: 'center center',
                                    flexShrink: 0,
                                }}
                            >
                                <img
                                    ref={imageRef}
                                    src={pageImageSrc ?? undefined}
                                    alt={`Page ${ctrl.preview.page.pageIndex + 1}`}
                                    className="studio-edit-page-image"
                                    crossOrigin="anonymous"
                                    draggable={false}
                                    style={{ width: '100%', height: '100%', position: 'absolute', inset: 0 }}
                                />
                                <StudioPageEditor
                                    ref={editorRef}
                                    page={ctrl.preview.page}
                                    width={canvasSize.width}
                                    height={canvasSize.height}
                                    pageSizePt={pageSizePt ?? undefined}
                                    activeTool={ctrl.tool}
                                    onActiveToolChange={ctrl.setTool}
                                    textLayerSpans={ctrl.textLayerSpans}
                                    samplePageBackground={samplePageBackground}
                                    isSelectMode={ctrl.isSelectMode}
                                    setIsSelectMode={ctrl.setIsSelectMode}
                                    textSelectionMode={ctrl.textSelectionMode}
                                    onTextSelectionModeChange={ctrl.setTextSelectionMode}
                                    textInteractionMode={ctrl.textInteractionMode}
                                    textAddMode={ctrl.textAddMode}
                                    onTextAddModeChange={ctrl.setTextAddMode}
                                    annotateColor={ctrl.annotateColor}
                                    annotateMode={ctrl.annotateMode}
                                    annotateStrokeWidth={ctrl.annotateMode === 'shapes' ? ctrl.shapeStrokeWidth : ctrl.annotateStrokeWidth}
                                    signMode={ctrl.signMode}
                                    signColor={ctrl.signDrawColor}
                                    signStrokeWidth={ctrl.signDrawStrokeWidth}
                                    onPendingSignDraftChange={setHasPendingDrawnSignature}
                                    onPendingAnnotatePenDraftChange={setHasPendingAnnotatePenDraft}
                                    shapePreset={ctrl.shapePreset}
                                    shapeColor={ctrl.shapeColor}
                                    shapeStrokeWidth={ctrl.shapeStrokeWidth}
                                    whiteoutColor={ctrl.whiteoutColor}
                                    watermarkOptions={ctrl.watermarkOptions}
                                    elements={ctrl.elements}
                                    onElementsChange={ctrl.setElements}
                                    onPushHistory={ctrl.pushHistory}
                                    selectedElementId={ctrl.selectedElementId}
                                    onSelectedElementIdChange={ctrl.setSelectedElementId}
                                    textEditor={ctrl.textEditor}
                                    onTextEditorChange={ctrl.setTextEditor}
                                    onInlineUiStateChange={ctrl.setInlineUiState}
                                    onMessageChange={ctrl.setMessage}
                                    onFinish={() => {
                                        if (ctrl.textEditor) ctrl.commitTextEditor();
                                        handleSave();
                                    }}
                                    onDiscard={() => {
                                        if (ctrl.hasDirtyChanges) {
                                            setPendingDiscard(() => () => {
                                                if (onClose) { onClose(); } else { ctrl.navigate('/studio'); }
                                            });
                                            return;
                                        }
                                        if (onClose) { onClose(); } else { ctrl.navigate('/studio'); }
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {ctrl.message && (
                    <div className="studio-edit-message-overlay">
                        <p className="studio-edit-message-text">{ctrl.message}</p>
                        <button type="button" className="studio-edit-message-close" onClick={() => ctrl.setMessage(null)}>
                            &times;
                        </button>
                    </div>
                )}
            </div>

            {typeof document !== 'undefined' && createPortal(
                <div className="studio-edit-bottom-save-wrap">
                    {ctrl.tool !== 'protect' && (
                        <button
                            type="button"
                            data-testid="studio-edit-save-close-btn"
                            className="studio-edit-btn-secondary studio-edit-fixed-close-btn"
                            onClick={() => { void handleSaveAndClose(); }}
                            disabled={ctrl.isApplying}
                            title="Save changes and return to the canvas"
                        >
                            Save &amp; close
                        </button>
                    )}
                    <button
                        type="button"
                        data-testid="studio-edit-save-btn"
                        className="studio-edit-btn-apply studio-edit-fixed-save-btn"
                        onClick={ctrl.tool === 'protect'
                            ? () => { void ctrl.protectAndReturnToStudio(ctrl.protectOptions); }
                            : handleSave}
                        disabled={ctrl.isApplying || (
                            ctrl.tool === 'protect'
                                ? (!protectPermissionsOnly && !protectUserPassword.trim())
                                : !hasPendingChanges
                        )}
                    >
                        {ctrl.isApplying
                            ? (ctrl.tool === 'protect' ? 'Protecting...' : ui.saving)
                            : (ctrl.tool === 'protect' ? ui.protect : ui.save)}
                    </button>
                </div>,
                document.body
            )}

        </section>
        {pendingDiscard && (
            <StudioDialog
                type="confirm"
                title={ui.unsavedConfirm}
                confirmLabel="Discard"
                onConfirm={() => { pendingDiscard(); setPendingDiscard(null); }}
                onCancel={() => setPendingDiscard(null)}
            />
        )}
    </>
    );
}
