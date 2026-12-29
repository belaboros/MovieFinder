import { useDeferredValue, useMemo } from 'react';
import { browse, prepare, type Browsed } from '../../domain/browse.ts';
import type { Preferences } from '../../domain/preferences.ts';
import type { ListedTitle } from '../../domain/title-list.ts';
import type { Chosen } from '../view-actions.ts';

/**
 * The titles for the chosen view and filters. The filters react at once, and the grid follows.
 * `isCurrent` tells whether it already has.
 */
export function useBrowse(titles: ListedTitle[], preferences: Preferences, chosen: Chosen, scoresExpired: boolean) {
  const prepared = useMemo(() => prepare(titles, preferences), [titles, preferences]);
  const drawn = useDeferredValue(chosen);
  const { view, filters, order } = drawn;
  const result: Browsed = useMemo(
    () => browse(prepared, { view, filters, order, preferences, scoresExpired }),
    [prepared, view, filters, order, preferences, scoresExpired],
  );
  return { result, isCurrent: drawn === chosen };
}

export function useYears(titles: ListedTitle[]): number[] {
  return useMemo(() => {
    const years = new Set(titles.flatMap(({ year }) => (year === null ? [] : [year])));
    return [...years].sort((a, b) => b - a);
  }, [titles]);
}
