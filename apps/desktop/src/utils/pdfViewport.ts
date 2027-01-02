import type { SyncTexPosition } from "../types";

export interface PageDimension {
  width: number;
  height: number;
}

export interface PageLayout {
  pageNumber: number;
  top: number;
  height: number;
  width: number;
}

export interface VisibleWindow {
  currentPage: number;
  startPage: number;
  endPage: number;
}

export function computePageLayouts(
  dimensions: PageDimension[],
  scale: number,
  gapPx: number,
  paddingTopPx: number
): { layouts: PageLayout[]; totalHeight: number; maxWidth: number } {
  const layouts: PageLayout[] = [];
  let cursorTop = paddingTopPx;
  let maxWidth = 0;

  for (let i = 0; i < dimensions.length; i += 1) {
    const dim = dimensions[i];
    const width = Math.max(1, dim.width * scale);
    const height = Math.max(1, dim.height * scale);
    layouts.push({
      pageNumber: i + 1,
      top: cursorTop,
      height,
      width,
    });
    if (width > maxWidth) {
      maxWidth = width;
    }
    cursorTop += height + (i < dimensions.length - 1 ? gapPx : paddingTopPx);
  }

  return {
    layouts,
    totalHeight: dimensions.length === 0 ? 0 : cursorTop,
    maxWidth,
  };
}

export function computeVisibleWindow(
  layouts: PageLayout[],
  scrollTop: number,
  viewportHeight: number,
  overscan = 1
): VisibleWindow {
  if (layouts.length === 0) {
    return { currentPage: 1, startPage: 1, endPage: 0 };
  }

  const viewTop = Math.max(0, scrollTop);
  const viewBottom = viewTop + Math.max(1, viewportHeight);

  let firstVisible = -1;
  let lastVisible = -1;
  let bestPage = 1;
  let bestOverlap = -1;
  let closestPage = 1;
  let closestDistance = Number.POSITIVE_INFINITY;

  for (let i = 0; i < layouts.length; i += 1) {
    const layout = layouts[i];
    const pageTop = layout.top;
    const pageBottom = layout.top + layout.height;

    const dist = Math.abs(pageTop - viewTop);
    if (dist < closestDistance) {
      closestDistance = dist;
      closestPage = layout.pageNumber;
    }

    const overlap = Math.min(viewBottom, pageBottom) - Math.max(viewTop, pageTop);
    if (overlap > 0) {
      if (firstVisible === -1) firstVisible = layout.pageNumber;
      lastVisible = layout.pageNumber;
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestPage = layout.pageNumber;
      }
    }
  }

  if (firstVisible === -1) {
    firstVisible = closestPage;
    lastVisible = closestPage;
    bestPage = closestPage;
  }

  const safeOverscan = Math.max(0, Math.floor(overscan));
  return {
    currentPage: bestPage,
    startPage: Math.max(1, firstVisible - safeOverscan),
    endPage: Math.min(layouts.length, lastVisible + safeOverscan),
  };
}

export function computeAnchoredScroll(
  prevScroll: number,
  viewportSize: number,
  prevScale: number,
  nextScale: number
): number {
  if (prevScale <= 0 || nextScale <= 0 || prevScale === nextScale) {
    return Math.max(0, prevScroll);
  }
  const center = prevScroll + viewportSize / 2;
  return Math.max(0, center * (nextScale / prevScale) - viewportSize / 2);
}

export function computeSyncScrollTop(
  layouts: PageLayout[],
  syncTarget: SyncTexPosition,
  scale: number,
  viewportHeight: number
): { pageNumber: number; scrollTop: number; highlightY: number } | null {
  if (layouts.length === 0) return null;

  const pageNumber = Math.min(layouts.length, Math.max(1, Math.round(syncTarget.page)));
  const layout = layouts[pageNumber - 1];
  if (!layout) return null;

  const rawY = Number.isFinite(syncTarget.y_pt) ? syncTarget.y_pt * scale : 0;
  const highlightY = Math.min(layout.height, Math.max(0, rawY));
  const scrollTop = Math.max(0, layout.top + highlightY - viewportHeight * 0.28);

  return {
    pageNumber,
    scrollTop,
    highlightY,
  };
}
