import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { SyncTexPosition } from "../types";
import {
  computeAnchoredScroll,
  computePageLayouts,
  computeSyncScrollTop,
  computeVisibleWindow,
  type PageDimension,
  type VisibleWindow,
} from "../utils/pdfViewport";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const PAGE_GAP_PX = 16;
const VIEWER_PADDING_TOP_PX = 16;
const MIN_SCALE = 0.5;
const MAX_SCALE = 3.0;
const PARALLEL_DIM_LIMIT = 60;
const HIGHLIGHT_DURATION_MS = 1600;

interface PdfViewerProps {
  pdfBytes: Uint8Array | null;
  scale: number;
  fitWidthSeq: number;
  syncTarget: SyncTexPosition | null;
  jumpSeq: number;
  renderErrorMessage: string;
  onScaleChange?: (nextScale: number) => void;
  onNumPagesChange?: (numPages: number) => void;
  onVisiblePageChange?: (page: number) => void;
}

interface PdfPageSlotProps {
  doc: PDFDocumentProxy;
  docVersion: number;
  pageNumber: number;
  width: number;
  height: number;
  scale: number;
  isInWindow: boolean;
  isDeferred: boolean;
  highlightY: number | null;
  onDimensionResolved?: (pageNumber: number, dim: PageDimension) => void;
}

function isCancelledError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: string }).name;
  return name === "RenderingCancelledException" || name === "AbortException";
}

const PdfPageSlot = memo(function PdfPageSlot({
  doc,
  docVersion,
  pageNumber,
  width,
  height,
  scale,
  isInWindow,
  isDeferred,
  highlightY,
  onDimensionResolved,
}: PdfPageSlotProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const [hasPainted, setHasPainted] = useState(false);

  // Reset painted indicator only when unmounted from window
  useEffect(() => {
    if (!isInWindow) {
      setHasPainted(false);
    }
  }, [isInWindow]);

  useEffect(() => {
    if (!isInWindow) {
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const activeCanvas = canvasRef.current;
    if (!activeCanvas) return;

    const renderPage = async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        onDimensionResolved?.(pageNumber, {
          width: baseViewport.width,
          height: baseViewport.height,
        });

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const viewport = page.getViewport({ scale });
        const pixelWidth = Math.max(1, Math.floor(viewport.width * dpr));
        const pixelHeight = Math.max(1, Math.floor(viewport.height * dpr));

        // Double buffer: render to offscreen canvas, then blit atomically onto the visible canvas
        const offscreen = document.createElement("canvas");
        offscreen.width = pixelWidth;
        offscreen.height = pixelHeight;
        const offCtx = offscreen.getContext("2d", { alpha: false });
        if (!offCtx) return;

        offCtx.fillStyle = "#ffffff";
        offCtx.fillRect(0, 0, pixelWidth, pixelHeight);

        const task = page.render({
          canvas: offscreen,
          canvasContext: offCtx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        renderTaskRef.current = task;
        await task.promise;
        if (cancelled) return;

        renderTaskRef.current = null;
        const target = canvasRef.current;
        if (!target) return;

        // Atomic swap avoids flickering between recompilations or zoom changes
        if (target.width !== pixelWidth) target.width = pixelWidth;
        if (target.height !== pixelHeight) target.height = pixelHeight;
        const targetCtx = target.getContext("2d", { alpha: false });
        if (targetCtx) {
          targetCtx.drawImage(offscreen, 0, 0);
        }
        setHasPainted(true);
      } catch (err) {
        if (!cancelled && !isCancelledError(err)) {
          // Swallow transient cancellation/destroyed-doc errors during rapid updates
          console.error(`Erro ao renderizar página ${pageNumber}:`, err);
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [doc, docVersion, pageNumber, scale, isInWindow, onDimensionResolved]);

  return (
    <div
      className={`pdf-page-slot${isDeferred ? " is-deferred" : ""}`}
      data-page-number={pageNumber}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        ...(isDeferred ? { containIntrinsicSize: `${width}px ${height}px` } : {}),
      }}
    >
      {isInWindow ? (
        <canvas
          ref={canvasRef}
          className={`pdf-page-canvas${hasPainted ? " is-ready" : ""}`}
          style={{ width: `${width}px`, height: `${height}px` }}
        />
      ) : null}

      {!hasPainted ? (
        <div className="pdf-page-placeholder" aria-hidden="true">
          <span>{pageNumber}</span>
        </div>
      ) : null}

      {highlightY !== null ? (
        <div
          className="pdf-synctex-highlight"
          style={{ top: `${highlightY}px` }}
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
});

export function PdfViewer({
  pdfBytes,
  scale,
  fitWidthSeq,
  syncTarget,
  jumpSeq,
  renderErrorMessage,
  onScaleChange,
  onNumPagesChange,
  onVisiblePageChange,
}: PdfViewerProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeDocRef = useRef<PDFDocumentProxy | null>(null);
  const activeTaskRef = useRef<PDFDocumentLoadingTask | null>(null);
  const prevScaleRef = useRef(scale);
  const lastReportedPageRef = useRef<number>(-1);
  const rafRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const lastJumpSeqRef = useRef<number>(0);
  const lastFitWidthSeqRef = useRef<number>(fitWidthSeq);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  const [docState, setDocState] = useState<{
    doc: PDFDocumentProxy;
    version: number;
    dimensions: PageDimension[];
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewportHeight, setViewportHeight] = useState<number>(600);
  const [visibleWindow, setVisibleWindow] = useState<VisibleWindow>({
    currentPage: 1,
    startPage: 1,
    endPage: 1,
  });
  const [highlight, setHighlight] = useState<{ pageNumber: number; y: number } | null>(null);

  const onNumPagesChangeRef = useRef(onNumPagesChange);
  onNumPagesChangeRef.current = onNumPagesChange;
  const onVisiblePageChangeRef = useRef(onVisiblePageChange);
  onVisiblePageChangeRef.current = onVisiblePageChange;
  const onScaleChangeRef = useRef(onScaleChange);
  onScaleChangeRef.current = onScaleChange;

  // Load PDF document in Web Worker; swap atomically (double buffering) only when ready
  useEffect(() => {
    if (!pdfBytes || pdfBytes.byteLength === 0) {
      const oldTask = activeTaskRef.current;
      activeTaskRef.current = null;
      activeDocRef.current = null;
      setDocState(null);
      setLoadError(null);
      onNumPagesChangeRef.current?.(0);
      if (oldTask) {
        void oldTask.destroy();
      }
      return;
    }

    let cancelled = false;
    let promoted = false;
    // Clone bytes so transferring the buffer to the Worker never detaches the caller's Uint8Array
    const loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice() });

    const load = async () => {
      try {
        const nextDoc = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }

        const numPages = nextDoc.numPages;
        const firstPage = await nextDoc.getPage(1);
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }

        const firstVp = firstPage.getViewport({ scale: 1 });
        const firstDim: PageDimension = {
          width: firstVp.width,
          height: firstVp.height,
        };

        let dimensions: PageDimension[];
        if (numPages <= PARALLEL_DIM_LIMIT) {
          dimensions = await Promise.all(
            Array.from({ length: numPages }, async (_, idx) => {
              if (idx === 0) return firstDim;
              const page = await nextDoc.getPage(idx + 1);
              const vp = page.getViewport({ scale: 1 });
              return { width: vp.width, height: vp.height };
            })
          );
          if (cancelled) {
            void loadingTask.destroy();
            return;
          }
        } else {
          dimensions = Array.from({ length: numPages }, () => ({ ...firstDim }));
        }

        const previousTask = activeTaskRef.current;
        activeTaskRef.current = loadingTask;
        activeDocRef.current = nextDoc;
        promoted = true;

        setLoadError(null);
        setDocState((prev) => ({
          doc: nextDoc,
          version: (prev?.version ?? 0) + 1,
          dimensions,
        }));
        onNumPagesChangeRef.current?.(numPages);

        if (previousTask && previousTask !== loadingTask) {
          void previousTask.destroy();
        }
      } catch (err) {
        if (cancelled || isCancelledError(err)) return;
        setLoadError(renderErrorMessage);
        console.error("Erro ao carregar PDF:", err);
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (!promoted) {
        void loadingTask.destroy();
      }
    };
  }, [pdfBytes, renderErrorMessage]);

  // Destroy active document on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      const task = activeTaskRef.current;
      activeTaskRef.current = null;
      activeDocRef.current = null;
      if (task) {
        void task.destroy();
      }
    };
  }, []);

  const handleDimensionResolved = useCallback((pageNumber: number, dim: PageDimension) => {
    setDocState((prev) => {
      if (!prev) return prev;
      const idx = pageNumber - 1;
      const existing = prev.dimensions[idx];
      if (
        !existing ||
        (Math.abs(existing.width - dim.width) < 0.5 &&
          Math.abs(existing.height - dim.height) < 0.5)
      ) {
        return prev;
      }
      const nextDims = prev.dimensions.slice();
      nextDims[idx] = dim;
      return { ...prev, dimensions: nextDims };
    });
  }, []);

  const { layouts, totalHeight } = useMemo(() => {
    if (!docState) {
      return { layouts: [], totalHeight: 0 };
    }
    return computePageLayouts(docState.dimensions, scale, PAGE_GAP_PX, VIEWER_PADDING_TOP_PX);
  }, [docState, scale]);

  const layoutsRef = useRef(layouts);
  layoutsRef.current = layouts;

  const updateVisibleWindow = useCallback(() => {
    const container = scrollContainerRef.current;
    const currentLayouts = layoutsRef.current;
    if (!container || currentLayouts.length === 0) return;

    const next = computeVisibleWindow(
      currentLayouts,
      container.scrollTop,
      container.clientHeight || viewportHeight,
      1
    );

    setVisibleWindow((prev) =>
      prev.currentPage === next.currentPage &&
      prev.startPage === next.startPage &&
      prev.endPage === next.endPage
        ? prev
        : next
    );

    if (lastReportedPageRef.current !== next.currentPage) {
      lastReportedPageRef.current = next.currentPage;
      onVisiblePageChangeRef.current?.(next.currentPage);
    }
  }, [viewportHeight]);

  // Keep viewport height synced with container resizes
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    setViewportHeight(container.clientHeight || 600);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextHeight = entry.contentRect.height;
      if (nextHeight > 0) {
        setViewportHeight(nextHeight);
      }
      updateVisibleWindow();
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, [updateVisibleWindow]);

  // Recompute visible window when layouts or viewportHeight change
  useEffect(() => {
    updateVisibleWindow();
  }, [layouts, viewportHeight, updateVisibleWindow]);

  // Keep viewport center anchored when zoom scale changes
  useLayoutEffect(() => {
    const prevScale = prevScaleRef.current;
    prevScaleRef.current = scale;
    if (prevScale === scale) return;

    const container = scrollContainerRef.current;
    if (!container) return;

    container.scrollTop = computeAnchoredScroll(
      container.scrollTop,
      container.clientHeight,
      prevScale,
      scale
    );
    container.scrollLeft = computeAnchoredScroll(
      container.scrollLeft,
      container.clientWidth,
      prevScale,
      scale
    );
  }, [scale]);

  // Ctrl/Cmd + Wheel smooth zoom
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      const cb = onScaleChangeRef.current;
      if (!cb) return;
      e.preventDefault();

      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const nextScale = Math.min(
        MAX_SCALE,
        Math.max(MIN_SCALE, Math.round(scaleRef.current * factor * 100) / 100)
      );
      if (nextScale !== scaleRef.current) {
        cb(nextScale);
      }
    };

    container.addEventListener("wheel", onWheel, { passive: false });
    return () => container.removeEventListener("wheel", onWheel);
  }, []);

  // Fit-width action triggered from PreviewPane toolbar
  useEffect(() => {
    if (fitWidthSeq === lastFitWidthSeqRef.current) return;
    lastFitWidthSeqRef.current = fitWidthSeq;

    const container = scrollContainerRef.current;
    const cb = onScaleChangeRef.current;
    if (!container || !cb || !docState || docState.dimensions.length === 0) return;

    const currentIdx = Math.min(
      docState.dimensions.length - 1,
      Math.max(0, visibleWindow.currentPage - 1)
    );
    const baseWidth = docState.dimensions[currentIdx]?.width ?? docState.dimensions[0].width;
    if (baseWidth <= 0) return;

    const availableWidth = Math.max(120, container.clientWidth - 40);
    const fitScale = Math.min(
      MAX_SCALE,
      Math.max(MIN_SCALE, Math.round((availableWidth / baseWidth) * 100) / 100)
    );
    cb(fitScale);
  }, [fitWidthSeq, docState, visibleWindow.currentPage]);

  // On-demand SyncTeX scroll jump
  useEffect(() => {
    if (jumpSeq === 0 || jumpSeq === lastJumpSeqRef.current) return;
    if (!syncTarget || layouts.length === 0) return;

    const container = scrollContainerRef.current;
    if (!container) return;

    lastJumpSeqRef.current = jumpSeq;
    const target = computeSyncScrollTop(
      layouts,
      syncTarget,
      scale,
      container.clientHeight || viewportHeight
    );
    if (!target) return;

    container.scrollTo({ top: target.scrollTop, behavior: "auto" });
    updateVisibleWindow();

    setHighlight({ pageNumber: target.pageNumber, y: target.highlightY });
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlight(null);
      highlightTimerRef.current = null;
    }, HIGHLIGHT_DURATION_MS);
  }, [jumpSeq, syncTarget, layouts, scale, viewportHeight, updateVisibleWindow]);

  const handleScroll = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      updateVisibleWindow();
    });
  }, [updateVisibleWindow]);

  if (loadError) {
    return (
      <div className="empty-state">
        <span>{loadError}</span>
      </div>
    );
  }

  return (
    <div
      ref={scrollContainerRef}
      className="pdf-viewer-scroll scroller"
      onScroll={handleScroll}
      aria-label="Preview PDF"
    >
      <div
        className="pdf-viewer-pages"
        style={{
          minHeight: totalHeight > 0 ? `${totalHeight}px` : undefined,
        }}
      >
        {docState &&
          layouts.map((layout) => {
            const isInWindow =
              layout.pageNumber >= visibleWindow.startPage &&
              layout.pageNumber <= visibleWindow.endPage;
            // Apply content-visibility: auto only to off-screen pages below the initial fold
            const isDeferred = !isInWindow && layout.pageNumber > 1;
            const highlightY =
              highlight && highlight.pageNumber === layout.pageNumber ? highlight.y : null;

            return (
              <PdfPageSlot
                key={layout.pageNumber}
                doc={docState.doc}
                docVersion={docState.version}
                pageNumber={layout.pageNumber}
                width={layout.width}
                height={layout.height}
                scale={scale}
                isInWindow={isInWindow}
                isDeferred={isDeferred}
                highlightY={highlightY}
                onDimensionResolved={handleDimensionResolved}
              />
            );
          })}
      </div>
    </div>
  );
}
