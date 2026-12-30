import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import type { Prepared } from '../../domain/browse.ts';
import type { ChangeEntry } from '../use-entries.ts';
import { Card } from './Card.tsx';
import { focusCard, isFocusLost } from './focus.ts';

const GAP = 18;
const NARROWEST = 156;
/** Everything below the poster, and the space to the next row. */
const TEXTS = 180;

interface Shape {
  width: number;
  /** Where the grid begins inside the scrolling part. The filters above it change their height. */
  top: number;
}

function useShape(grid: RefObject<HTMLDivElement | null>): Shape {
  const [shape, setShape] = useState<Shape>({ width: 0, top: 0 });
  useLayoutEffect(() => {
    const element = grid.current;
    const parent = element?.parentElement;
    if (!element || !parent) return;
    const measure = () => {
      const next = { width: element.clientWidth, top: element.offsetTop };
      setShape((known) => (known.width === next.width && known.top === next.top ? known : next));
    };
    measure();
    // Whatever moves the grid also changes the size of what is around it.
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [grid]);
  return shape;
}

interface Layout {
  columns: number;
  rowHeight: number;
  top: number;
}

const heightOf = (index: number, { columns, rowHeight, top }: Layout) => top + Math.floor(index / columns) * rowHeight;

/** For example by a new notice above the grid. */
const isMoved = (before: Layout, after: Layout, scrolled: number) => before.top !== after.top && scrolled > before.top;

/** The opened title when it is in view, or else the first title in view. */
function findSteady(before: Layout, opened: number, { scrollTop, clientHeight }: HTMLElement): number {
  const y = heightOf(opened, before) - scrollTop;
  if (opened >= 0 && y > -before.rowHeight && y < clientHeight) return opened;
  return Math.max(0, Math.ceil((scrollTop - before.top) / before.rowHeight)) * before.columns;
}

/** When the number of columns or the height above the grid changes, the titles stay where they are on the screen. */
function useSteadyView(scroller: RefObject<HTMLElement | null>, { columns, rowHeight, top }: Layout, items: Prepared[], open: string | null) {
  const last = useRef<Layout & { open: string | null }>(null);
  useLayoutEffect(() => {
    const before = last.current;
    const after = { columns, rowHeight, top, open: open ?? before?.open ?? null };
    last.current = after;
    const main = scroller.current;
    if (!before?.top || !main?.scrollTop) return;
    if (before.rowHeight === rowHeight && !isMoved(before, after, main.scrollTop)) return;
    const steady = findSteady(before, items.findIndex(({ title }) => title.id === after.open), main);
    main.scrollTop += heightOf(steady, after) - heightOf(steady, before);
  }, [scroller, columns, rowHeight, top, items, open]);
}

interface Focused {
  id: string;
  index: number;
}

/** The place of the title that had the focus last. It keeps the focus when it moves. When it leaves the list, the next one gets it. */
function useFocused(grid: RefObject<HTMLElement | null>, items: Prepared[]) {
  const [focused, setFocused] = useState<Focused | null>(null);
  useEffect(() => {
    const onElsewhere = ({ target }: FocusEvent) => {
      if (!grid.current?.contains(target as Node)) setFocused(null);
    };
    document.addEventListener('focusin', onElsewhere);
    return () => document.removeEventListener('focusin', onElsewhere);
  }, [grid]);
  const index = useMemo(() => {
    const now = focused ? items.findIndex(({ title }) => title.id === focused.id) : -1;
    return now < 0 ? Math.min(focused?.index ?? -1, items.length - 1) : now;
  }, [items, focused]);
  useEffect(() => {
    if (focused && isFocusLost()) focusCard(items[index]?.title.id);
  }, [items, focused, index]);
  const onFocus = (id: string, index: number) =>
    setFocused((last) => (last?.id === id && last.index === index ? last : { id, index }));
  return { index, onFocus };
}

/** The rows to draw. The one with the focus stays, because the keyboard would otherwise stop scrolling. */
function rowsFor(range: Range, focusedRow: number): number[] {
  const rows = defaultRangeExtractor(range);
  if (focusedRow < 0 || focusedRow >= range.count || rows.includes(focusedRow)) return rows;
  return [...rows, focusedRow].sort((a, b) => a - b);
}

interface Props {
  scroller: RefObject<HTMLElement | null>;
  items: Prepared[];
  open: string | null;
  dimBlacklisted: boolean;
  onOpen(id: string): void;
  onChange: ChangeEntry;
}

/** Draws only the rows in view and a few more, however long the list is. */
export const PosterGrid = memo(function PosterGrid({ scroller, items, open, dimBlacklisted, onOpen, onChange }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const { width, top } = useShape(grid);
  const columns = Math.max(2, Math.floor((width + GAP) / (NARROWEST + GAP)));
  const rowHeight = Math.round(((width - GAP * (columns - 1)) / columns) * 1.5) + TEXTS;
  const count = width ? Math.ceil(items.length / columns) : 0;
  useSteadyView(scroller, { columns, rowHeight, top }, items, open);
  const { index: focused, onFocus } = useFocused(grid, items);
  const rows = useVirtualizer({
    count,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: 1,
    rangeExtractor: (range) => rowsFor(range, Math.floor(focused / columns)),
    scrollMargin: top,
  });
  useLayoutEffect(() => rows.measure(), [rows, rowHeight]);

  return (
    <div ref={grid} role="list" aria-label="Titles" className="grid" style={{ height: count * rowHeight }}>
      {rows.getVirtualItems().map(({ index }) => (
        <div
          key={index}
          role="presentation"
          className="grid-row"
          style={{ transform: `translateY(${index * rowHeight}px)`, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {items.slice(index * columns, (index + 1) * columns).map((item, column) => (
            <div key={item.title.id} role="listitem" aria-setsize={items.length} aria-posinset={index * columns + column + 1} onFocus={() => onFocus(item.title.id, index * columns + column)}>
              <Card
                item={item}
                isOpen={item.title.id === open}
                dimBlacklisted={dimBlacklisted}
                onOpen={onOpen}
                onChange={onChange}
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
});
