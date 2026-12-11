import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useSettings } from "../stores/settings";
import { textScale } from "../util/textScale";
import {
  buildLayout,
  rowAtY,
  type Geometry,
  type Group,
  type Layout,
} from "../util/layout";
import type { FileEntry } from "../types";

export const DETAILS_ROW = 34;
export const COMPACT_DETAILS_ROW = 24;
export const DETAILS_HEADER = 32;
export const DETAILS_GUTTER = 36;
export const DETAILS_GROUP_H = 36;
export const GRID_GROUP_H = 36;
export const GRID_GAP = 4;
/** Icon view sizes, Explorer's Small to Extra large. The default is 72. */
export const ICON_SIZES: [number, string][] = [
  [48, "Small"],
  [72, "Medium"],
  [96, "Large"],
  [128, "Extra large"],
];
/** Tile height: padding, icon, gap, two lines of name and the info line if shown. Keep in step with .gtile and .ginfo. */
export const gridTileH = (icon: number, info = false) => icon + 56.5 + (info ? 16 : 0);
export const gridTileW = (icon: number) => icon + 32;
export const GRID_TILE_H = gridTileH(72);
export const GRID_MIN_W = gridTileW(72);
export const GRID_PAD_X = 12;
export const GRID_PAD_TOP = 8;
export const GRID_PAD_BOTTOM = 16;

const OVERSCAN_ROWS = 6;
/* Keep the rendered window while the view stays this many rows inside it.
   Scrolling then re-renders every few rows, not every row. */
const SLACK_ROWS = 3;

export interface VirtualWindow {
  /** Entry range [first, last) of the rendered rows. */
  first: number;
  last: number;
  firstRow: number;
  lastRow: number;
  cols: number;
  layout: Layout;
}

const DETAILS_GEOM: Geometry = { rowH: DETAILS_ROW, headerH: DETAILS_GROUP_H, gap: 0 };

const layouts = new WeakMap<HTMLElement, Layout>();

export const layoutOf = (list: HTMLElement | null): Layout | undefined =>
  list ? layouts.get(list) : undefined;

export const scroller = (list: HTMLElement | null) =>
  list?.closest<HTMLElement>(".content") ?? null;

export function gridColumns(list: HTMLElement | null): number {
  const el = scroller(list);
  if (!el) return 1;
  // Prefer the track list of the browser. The CSS uses rounded rem values,
  // so the math below can differ by one column at exact widths or non-default text sizes.
  if (list) {
    const tracks = getComputedStyle(list).gridTemplateColumns;
    if (tracks && tracks !== "none") {
      const n = tracks.split(" ").filter((t) => t.endsWith("px")).length;
      if (n > 0) return n;
    }
  }
  const k = textScale();
  return Math.max(
    1,
    Math.floor(
      (el.clientWidth - GRID_PAD_X * 2 * k + GRID_GAP * k) /
        ((GRID_MIN_W + GRID_GAP) * k)
    )
  );
}

export function useVirtualWindow(
  listRef: RefObject<HTMLElement | null>,
  count: number,
  grid: boolean,
  groups: Group[] | null,
  iconSize = 72
): VirtualWindow {
  const scaleSetting = useSettings((s) => s.textScale);
  const itemInfo = useSettings((s) => s.gridItemInfo);
  const compact = useSettings((s) => !grid && s.compactList);
  const [cols, setCols] = useState(1);
  const layout = useMemo(
    () =>
      buildLayout(
        count,
        groups,
        cols,
        grid ? { rowH: gridTileH(iconSize, itemInfo), headerH: GRID_GROUP_H, gap: GRID_GAP } : compact ? { ...DETAILS_GEOM, rowH: COMPACT_DETAILS_ROW } : DETAILS_GEOM
      ),
    [count, groups, cols, grid, iconSize, itemInfo, compact]
  );
  const [win, setWin] = useState<VirtualWindow>(() => {
    const lastRow = Math.min(layout.rows.length, 80);
    return {
      first: 0,
      last: lastRow >= layout.rows.length ? count : layout.rows[lastRow].start,
      firstRow: 0,
      lastRow,
      cols,
      layout,
    };
  });

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) layouts.set(list, layout);
  }, [layout, listRef]);

  const measure = useCallback(() => {
    const el = scroller(listRef.current);
    if (!el) return;
    const c = grid ? gridColumns(listRef.current) : 1;
    if (c !== cols) {
      setCols(c);
      return;
    }
    const k = textScale();
    const { rows } = layout;
    if (rows.length === 0) return;
    const base = (grid ? GRID_PAD_TOP : DETAILS_HEADER) * k;
    const y0 = (el.scrollTop - base) / k;
    const y1 = (el.scrollTop + el.clientHeight - base) / k;
    const seenFirst = rowAtY(layout, y0);
    const seenLast = rowAtY(layout, y1) + 1;
    const firstRow = Math.max(0, seenFirst - OVERSCAN_ROWS);
    const lastRow = Math.min(rows.length, seenLast + OVERSCAN_ROWS);
    const first = rows[firstRow].start;
    const last = lastRow >= rows.length ? count : rows[lastRow].start;
    setWin((w) => {
      if (w.cols !== c || w.layout !== layout) {
        return { first, last, firstRow, lastRow, cols: c, layout };
      }
      if (w.firstRow === firstRow && w.lastRow === lastRow) return w;
      const topOk = w.firstRow === 0 || seenFirst >= w.firstRow + SLACK_ROWS;
      const bottomOk = w.lastRow >= rows.length || seenLast <= w.lastRow - SLACK_ROWS;
      return topOk && bottomOk ? w : { first, last, firstRow, lastRow, cols: c, layout };
    });
    // `scaleSetting` is not read here, but a new text size changes the measured rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listRef, layout, cols, count, grid, scaleSetting]);

  useLayoutEffect(() => {
    measure();
    const el = scroller(listRef.current);
    if (!el) return;
    let raf = 0;
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        measure();
      });
    };
    el.addEventListener("scroll", schedule, { passive: true });
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", schedule);
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [measure, listRef]);

  // `win` is one render behind a layout change. Never return a stale layout.
  return useMemo(() => (win.layout === layout ? win : { ...win, layout }), [win, layout]);
}

export function scrollToIndex(list: HTMLElement | null, index: number, grid: boolean) {
  const el = scroller(list);
  const layout = layoutOf(list);
  if (!el || !layout) return;
  const k = textScale();
  const ri = layout.rowOf[index];
  const row = layout.rows[ri];
  if (!row) return;
  // Show the header of a group with its first row.
  const head = layout.rows[ri - 1]?.group ? layout.rows[ri - 1] : row;
  const base = (grid ? GRID_PAD_TOP : DETAILS_HEADER) * k;
  const sticky = grid ? 0 : DETAILS_HEADER * k;
  const rowTop = base + head.top * k;
  const rowBottom = base + (row.top + row.height) * k;
  const pad = grid ? GRID_PAD_TOP * k : 0;
  if (rowTop < el.scrollTop + sticky) {
    el.scrollTop = Math.max(0, rowTop - sticky - pad);
  } else if (rowBottom > el.scrollTop + el.clientHeight) {
    el.scrollTop = rowBottom - el.clientHeight + pad;
  }
}

export function useRevealRenaming(
  listRef: RefObject<HTMLElement | null>,
  entries: FileEntry[],
  renaming: string | null,
  grid: boolean
) {
  const revealed = useRef<string | null>(null);
  useEffect(() => {
    if (!renaming) {
      revealed.current = null;
      return;
    }
    if (revealed.current === renaming) return;
    const i = entries.findIndex((e) => e.path === renaming);
    if (i < 0) return;
    revealed.current = renaming;
    scrollToIndex(listRef.current, i, grid);
  }, [renaming, entries, listRef, grid]);
}
