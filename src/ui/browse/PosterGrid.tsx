import { memo, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { Prepared } from '../../domain/browse.ts';
import type { ChangeEntry } from '../use-entries.ts';
import { Card } from './Card.tsx';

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
  const rows = useVirtualizer({
    count: width ? Math.ceil(items.length / columns) : 0,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: 1,
    scrollMargin: top,
  });
  useLayoutEffect(() => rows.measure(), [rows, rowHeight]);

  return (
    <div ref={grid} role="list" aria-label="Titles" className="grid" style={{ height: rows.getTotalSize() }}>
      {rows.getVirtualItems().map(({ index, start }) => (
        <div
          key={index}
          role="presentation"
          className="grid-row"
          style={{ transform: `translateY(${start - top}px)`, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {items.slice(index * columns, (index + 1) * columns).map((item, column) => (
            <div key={item.title.id} role="listitem" aria-setsize={items.length} aria-posinset={index * columns + column + 1}>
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
