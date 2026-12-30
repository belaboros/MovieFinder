export type Stars = 1 | 2 | 3 | 4 | 5;

/** What the user has said about one title. */
export interface Entry {
  watched: boolean;
  rating: Stars | null;
  onWatchlist: boolean;
  onBlacklist: boolean;
}

export type Mark = 'watched' | 'watchlist' | 'blacklist';
export type EntryChange = { mark: Mark; on: boolean } | { rating: Stars | null };

export const NO_ENTRY: Entry = { watched: false, rating: null, onWatchlist: false, onBlacklist: false };

export const hasMark = (entry: Entry) => entry.watched || entry.onWatchlist || entry.onBlacklist;

const MARKING: Record<Mark, Partial<Entry>> = {
  watched: { watched: true, onWatchlist: false },
  watchlist: { onWatchlist: true, onBlacklist: false },
  blacklist: { onBlacklist: true, onWatchlist: false },
};
const UNMARKING: Record<Mark, Partial<Entry>> = {
  watched: { watched: false, rating: null },
  watchlist: { onWatchlist: false },
  blacklist: { onBlacklist: false },
};

/** The lists contradict each other in some cases, so one change can touch several of them. */
export function changeEntry(entry: Entry, change: EntryChange): Entry {
  if ('mark' in change) return { ...entry, ...(change.on ? MARKING : UNMARKING)[change.mark] };
  if (change.rating === null) return { ...entry, rating: null };
  return { ...entry, ...MARKING.watched, rating: change.rating };
}
