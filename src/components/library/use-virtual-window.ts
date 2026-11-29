import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { GridDensity, LibraryViewMode } from "./library-types";

type LayoutMetrics = {
  columns: number;
  rowStride: number;
  listOffsetTop: number;
  viewportHeight: number;
};

export type VirtualWindow = {
  startIndex: number;
  endIndex: number;
  paddingTop: number;
  paddingBottom: number;
};

const LIST_ROW_HEIGHT = 56;
const INITIAL_GRID_ITEMS = 35;
const INITIAL_LIST_ITEMS = 24;

function computeWindow(
  metrics: LayoutMetrics | null,
  scrollTop: number,
  itemCount: number,
  mode: LibraryViewMode,
): VirtualWindow {
  if (itemCount === 0) {
    return { startIndex: 0, endIndex: 0, paddingTop: 0, paddingBottom: 0 };
  }
  if (!metrics) {
    return { startIndex: 0, endIndex: itemCount, paddingTop: 0, paddingBottom: 0 };
  }

  const totalRows = Math.ceil(itemCount / metrics.columns);
  const overscanBefore = mode === "grid" ? 2 : 6;
  const overscanAfter = mode === "grid" ? 3 : 8;

  const visibleTop = scrollTop - metrics.listOffsetTop;
  const visibleBottom = visibleTop + metrics.viewportHeight;

  const firstVisibleRow = Math.floor(Math.max(0, visibleTop) / metrics.rowStride);
  const lastVisibleRow = Math.ceil(Math.max(0, visibleBottom) / metrics.rowStride);

  const startRow = Math.max(0, Math.min(totalRows - 1, firstVisibleRow - overscanBefore));
  const endRow = Math.min(totalRows, Math.max(startRow + 1, lastVisibleRow + overscanAfter));

  return {
    startIndex: startRow * metrics.columns,
    endIndex: Math.min(itemCount, endRow * metrics.columns),
    paddingTop: Math.round(startRow * metrics.rowStride),
    paddingBottom: Math.round(Math.max(0, totalRows - endRow) * metrics.rowStride),
  };
}

function measureLayout(listEl: HTMLUListElement, mode: LibraryViewMode): {
  scrollEl: HTMLElement;
  metrics: LayoutMetrics;
} | null {
  const scrollEl = listEl.closest<HTMLElement>("[data-scroll-container]");
  if (!scrollEl) return null;

  const viewportHeight = scrollEl.clientHeight;
  if (viewportHeight <= 0) return null;

  const listRect = listEl.getBoundingClientRect();
  if (listRect.width <= 0) return null;

  const scrollRect = scrollEl.getBoundingClientRect();
  const listOffsetTop = listRect.top - scrollRect.top + scrollEl.scrollTop;

  if (mode === "list") {
    const firstItem = listEl.firstElementChild as HTMLElement | null;
    const measured = firstItem?.getBoundingClientRect().height ?? 0;
    const rowStride = measured > 0 ? measured : LIST_ROW_HEIGHT;
    return {
      scrollEl,
      metrics: { columns: 1, rowStride, listOffsetTop, viewportHeight },
    };
  }

  const style = window.getComputedStyle(listEl);
  const tracks = style.gridTemplateColumns.trim().split(/\s+/).filter(Boolean);
  const colWidth = tracks.length > 0 ? Number.parseFloat(tracks[0]) : Number.NaN;
  if (!Number.isFinite(colWidth) || colWidth <= 0) return null;

  const rowGap = Number.parseFloat(style.rowGap) || 0;
  // Las portadas usan `aspect-[2/3]`, así que su altura es exactamente 1.5x el ancho de columna.
  const rowStride = colWidth * 1.5 + rowGap;

  return {
    scrollEl,
    metrics: { columns: tracks.length, rowStride, listOffsetTop, viewportHeight },
  };
}

function sameWindow(a: VirtualWindow, b: VirtualWindow) {
  return (
    a.startIndex === b.startIndex &&
    a.endIndex === b.endIndex &&
    a.paddingTop === b.paddingTop &&
    a.paddingBottom === b.paddingBottom
  );
}

/**
 * Virtualiza las filas visibles de la cuadrícula 2:3 o lista editorial de Biblioteca
 * manteniendo el flujo CSS Grid real mediante `paddingTop` y `paddingBottom`.
 * Si no hay métricas de viewport (p. ej. jsdom en tests), renderiza todos los elementos.
 */
export function useVirtualWindow({
  listRef,
  itemCount,
  mode,
  density,
  active = true,
}: {
  listRef: RefObject<HTMLUListElement | null>;
  itemCount: number;
  mode: LibraryViewMode;
  density: GridDensity;
  active?: boolean;
}): VirtualWindow {
  const [windowRange, setWindowRange] = useState<VirtualWindow>(() => ({
    startIndex: 0,
    endIndex: Math.min(itemCount, mode === "grid" ? INITIAL_GRID_ITEMS : INITIAL_LIST_ITEMS),
    paddingTop: 0,
    paddingBottom: 0,
  }));

  const metricsRef = useRef<LayoutMetrics | null>(null);
  const itemCountRef = useRef(itemCount);
  const modeRef = useRef(mode);
  itemCountRef.current = itemCount;
  modeRef.current = mode;

  useLayoutEffect(() => {
    if (!active) return;

    const listEl = listRef.current;
    if (!listEl) {
      metricsRef.current = null;
      return;
    }

    let rafId = 0;
    let scrollEl: HTMLElement | null = null;

    const syncFromScroll = () => {
      const next = computeWindow(
        metricsRef.current,
        scrollEl?.scrollTop ?? 0,
        itemCountRef.current,
        modeRef.current,
      );
      setWindowRange((prev) => (sameWindow(prev, next) ? prev : next));
    };

    const remeasure = () => {
      const measured = measureLayout(listEl, modeRef.current);
      scrollEl = measured?.scrollEl ?? null;
      metricsRef.current = measured?.metrics ?? null;
      syncFromScroll();
    };

    const onScroll = () => {
      if (rafId !== 0) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        syncFromScroll();
      });
    };

    remeasure();

    const activeScrollEl = scrollEl ?? listEl.closest<HTMLElement>("[data-scroll-container]");
    activeScrollEl?.addEventListener("scroll", onScroll, { passive: true });

    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      let lastListWidth = listEl.clientWidth;
      let lastViewportHeight = activeScrollEl?.clientHeight ?? 0;
      ro = new ResizeObserver(() => {
        const nextWidth = listEl.clientWidth;
        const nextViewportHeight = activeScrollEl?.clientHeight ?? 0;
        if (nextWidth === lastListWidth && nextViewportHeight === lastViewportHeight) return;
        lastListWidth = nextWidth;
        lastViewportHeight = nextViewportHeight;
        remeasure();
      });
      ro.observe(listEl);
      if (activeScrollEl) ro.observe(activeScrollEl);
    }
    window.addEventListener("resize", remeasure, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      activeScrollEl?.removeEventListener("scroll", onScroll);
      ro?.disconnect();
      window.removeEventListener("resize", remeasure);
    };
  }, [active, density, itemCount, listRef, mode]);

  // Al reducirse `itemCount` (p. ej. al buscar), recortamos al instante sin esperar al efecto.
  const clampedStart = Math.min(windowRange.startIndex, itemCount);
  const clampedEnd = Math.min(windowRange.endIndex, itemCount);
  if (clampedStart !== windowRange.startIndex || clampedEnd !== windowRange.endIndex) {
    return {
      startIndex: clampedStart,
      endIndex: clampedEnd,
      paddingTop: clampedStart === 0 ? 0 : windowRange.paddingTop,
      paddingBottom: clampedEnd >= itemCount ? 0 : windowRange.paddingBottom,
    };
  }

  return windowRange;
}
