import { combinedScore, matches, type Preferences } from './preferences.ts';
import type { StyleId } from './styles.ts';
import type { ListedTitle } from './title-list.ts';
import type { Kind } from './title.ts';
import type { ViewId } from './views.ts';

export interface Filters {
  search: string;
  kind: Kind | null;
  from: number | null;
  to: number | null;
  genres: string[];
  styles: StyleId[];
  hideStore: boolean;
  hideWatched: boolean;
  hideBlacklisted: boolean;
  /** Only titles that match the preferences. */
  mine: boolean;
  onlyNew: boolean;
}

export const NO_FILTERS: Filters = {
  search: '',
  kind: null,
  from: null,
  to: null,
  genres: [],
  styles: [],
  hideStore: false,
  hideWatched: false,
  hideBlacklisted: true,
  mine: false,
  onlyNew: false,
};

/** Whether any filter differs from the state without filters. */
export const isFiltered = (filters: Filters) => JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

export interface Order {
  by: 'score' | 'year' | 'title';
  down: boolean;
}
export const FIRST_ORDER: Order = { by: 'score', down: true };

/** A title with everything that would be slow to work out again for each click. */
export interface Prepared {
  title: ListedTitle;
  score: number | null;
  searchText: string;
  /** Its position in the alphabet. Comparing texts while sorting would be slow. */
  place: number;
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();

const searchTexts = new WeakMap<ListedTitle, string>();
function searchTextOf(title: ListedTitle): string {
  const text = searchTexts.get(title) ?? plain(title.name);
  searchTexts.set(title, text);
  return text;
}

/** Expects the titles in alphabetical order. */
export const prepare = (titles: ListedTitle[], preferences: Preferences): Prepared[] =>
  titles.map((title, place) => ({
    title,
    score: combinedScore(title.scores, preferences),
    searchText: searchTextOf(title),
    place,
  }));

const LISTS: Partial<Record<ViewId, (title: ListedTitle) => boolean>> = {
  browse: ({ offer }) => offer !== 'gone',
  watchlist: ({ entry }) => entry.onWatchlist,
  watched: ({ entry }) => entry.watched,
  blacklist: ({ entry }) => entry.onBlacklist,
};
const inView = (view: ViewId, title: ListedTitle) => LISTS[view]?.(title) ?? false;

export const canHideWatched = (view: ViewId) => view === 'browse' || view === 'watchlist';
export const canHideBlacklisted = (view: ViewId) => view === 'browse';

interface Options {
  view: ViewId;
  filters: Filters;
  order: Order;
  preferences: Preferences;
  scoresExpired: boolean;
}
type Test = (item: Prepared) => boolean;

function yearTest({ from, to }: Filters): Test {
  const [low, high] = from !== null && to !== null && from > to ? [to, from] : [from, to];
  return ({ title: { year } }) => year !== null && year >= (low ?? -Infinity) && year <= (high ?? Infinity);
}

/** Only the filters that are in use, so that the others cost nothing. */
function testsFor({ view, filters, preferences, scoresExpired }: Options): Test[] {
  const search = plain(filters.search);
  const all: [boolean, Test][] = [
    [search !== '', ({ searchText }) => searchText.includes(search)],
    [filters.kind !== null, ({ title }) => title.kind === filters.kind],
    [filters.from !== null || filters.to !== null, yearTest(filters)],
    [filters.genres.length > 0, ({ title }) => title.genres.some((genre) => filters.genres.includes(genre))],
    [filters.styles.length > 0 && !scoresExpired, ({ title }) => title.styles.some((style) => filters.styles.includes(style))],
    [filters.hideStore, ({ title }) => title.offer !== 'store'],
    [filters.hideWatched && canHideWatched(view), ({ title }) => !title.entry.watched],
    [filters.mine, ({ title }) => matches(title, preferences, scoresExpired)],
    [filters.onlyNew, ({ title }) => title.isNew],
  ];
  return all.filter(([used]) => used).map(([, test]) => test);
}

function compare({ by, down }: Order): (a: Prepared, b: Prepared) => number {
  const direction = down ? -1 : 1;
  if (by === 'title') return (a, b) => (a.place - b.place) * direction;
  const value = by === 'score' ? (item: Prepared) => item.score : (item: Prepared) => item.title.year;
  return (a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === y) return a.place - b.place;
    if (x === null || y === null) return x === null ? 1 : -1; // Unknown values come last in both directions.
    return (x - y) * direction;
  };
}

export interface Browsed {
  shown: Prepared[];
  /** Titles in this view before filtering. */
  total: number;
  /** Titles left out because they are on the blacklist. */
  hidden: number;
}

export function browse(titles: Prepared[], options: Options): Browsed {
  const here = titles.filter(({ title }) => inView(options.view, title));
  const hide = options.filters.hideBlacklisted && canHideBlacklisted(options.view);
  const base = hide ? here.filter(({ title }) => !title.entry.onBlacklist) : here;
  const tests = testsFor(options);
  const shown = base.filter((item) => tests.every((test) => test(item))).sort(compare(options.order));
  return { shown, total: base.length, hidden: here.length - base.length };
}

/** How many titles each view has, for the sidebar. */
export function sizes(titles: ListedTitle[], hideBlacklisted: boolean): Partial<Record<ViewId, number>> {
  const count = (view: ViewId) => titles.filter((title) => inView(view, title)).length;
  const offered = titles.filter((title) => inView('browse', title) && !(hideBlacklisted && title.entry.onBlacklist));
  return { browse: offered.length, watchlist: count('watchlist'), watched: count('watched'), blacklist: count('blacklist') };
}
