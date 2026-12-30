import { browse, NO_FILTERS, prepare, sizes, type Filters, type Order } from './browse.ts';
import { changeEntry, NO_ENTRY, type Entry } from './entry.ts';
import { combinedScore, FIRST_PREFERENCES, matches, type Preferences } from './preferences.ts';
import type { ListedTitle } from './title-list.ts';
import type { ViewId } from './views.ts';

const title = (name: string, change: Partial<ListedTitle> = {}): ListedTitle => ({
  id: name,
  kind: 'movie',
  imdbId: null,
  tmdbId: null,
  name,
  year: 2020,
  genres: [],
  offer: 'included',
  scores: {},
  styles: [],
  isNew: false,
  hasPoster: false,
  entry: NO_ENTRY,
  ...change,
});
const entry = (change: Partial<Entry>): Entry => ({ ...NO_ENTRY, ...change });
const like = (change: Partial<Preferences>): Preferences => ({ ...FIRST_PREFERENCES, ...change });

interface Show {
  view?: ViewId;
  filters?: Partial<Filters>;
  order?: Order;
  preferences?: Preferences;
  scoresExpired?: boolean;
}
const run = (titles: ListedTitle[], { view = 'browse', filters, order, preferences = FIRST_PREFERENCES, scoresExpired = false }: Show = {}) =>
  browse(prepare(titles, preferences), {
    view,
    filters: { ...NO_FILTERS, ...filters },
    order: order ?? { by: 'title', down: false },
    preferences,
    scoresExpired,
  });
const names = (titles: ListedTitle[], show?: Show) => run(titles, show).shown.map((item) => item.title.name);

test.each([
  [entry({ onWatchlist: true }), { mark: 'blacklist', on: true }, entry({ onBlacklist: true })],
  [entry({ onBlacklist: true }), { mark: 'watchlist', on: true }, entry({ onWatchlist: true })],
  [entry({ onWatchlist: true }), { mark: 'watched', on: true }, entry({ watched: true })],
  [entry({ watched: true, rating: 4 }), { mark: 'watched', on: false }, NO_ENTRY],
  [entry({ onWatchlist: true }), { rating: 5 }, entry({ watched: true, rating: 5 })],
  [entry({ watched: true, rating: 5 }), { rating: null }, entry({ watched: true })],
  [entry({ onWatchlist: true }), { mark: 'watchlist', on: false }, NO_ENTRY],
  [entry({ onBlacklist: true }), { mark: 'blacklist', on: false }, NO_ENTRY],
] as const)('%j with %j becomes %j', (before, change, after) => {
  expect(changeEntry(before, change)).toEqual(after);
});

test('the combined score is the average of the chosen scores that exist', () => {
  const only = (...ids: string[]) =>
    like({ scores: Object.fromEntries(Object.entries(FIRST_PREFERENCES.scores).map(([id, s]) => [id, { ...s, on: ids.includes(id) }])) as Preferences['scores'] });
  expect(combinedScore({ imdb: 80, tmdb: 71 }, FIRST_PREFERENCES)).toBe(76);
  expect(combinedScore({ imdb: 80, tmdb: 71 }, only('imdb', 'metacritic'))).toBe(80);
  expect(combinedScore({ imdb: 80 }, only('metacritic'))).toBeNull();
  expect(combinedScore({ imdb: 80, tmdb: 70 }, only())).toBe(75);
});

test('titles without a score or year come last in both directions', () => {
  const titles = [title('A', { year: null }), title('B', { scores: { imdb: 50 }, year: 2001 }), title('C', { scores: { imdb: 90 }, year: 1999 }), title('D', { scores: { imdb: 90 }, year: 1999 })];
  expect(names(titles, { order: { by: 'score', down: true } })).toEqual(['C', 'D', 'B', 'A']);
  expect(names(titles, { order: { by: 'score', down: false } })).toEqual(['B', 'C', 'D', 'A']);
  expect(names(titles, { order: { by: 'year', down: true } })).toEqual(['B', 'C', 'D', 'A']);
  expect(names(titles, { order: { by: 'year', down: false } })).toEqual(['C', 'D', 'B', 'A']);
  expect(names(titles, { order: { by: 'title', down: true } })).toEqual(['D', 'C', 'B', 'A']);
});

test('minimums are joined by AND or OR, and a missing score is skipped', () => {
  const mixed = title('A', { scores: { imdb: 60, tmdb: 80 } });
  expect(matches(mixed, like({ combine: 'and' }), false)).toBe(false);
  expect(matches(mixed, like({ combine: 'or' }), false)).toBe(true);
  expect(matches(title('A', { scores: { imdb: 70 } }), like({ combine: 'and' }), false)).toBe(true);
  expect(matches(title('A'), like({ combine: 'or' }), false)).toBe(true);
  const withoutImdb = { ...FIRST_PREFERENCES.scores, imdb: { on: false, min: 70 } };
  expect(matches(mixed, like({ scores: withoutImdb }), false)).toBe(true);
});

test('one chosen genre or style is enough', () => {
  const taste = like({ genres: ['Drama'], styles: ['spy'] });
  expect(matches(title('A', { genres: ['Drama', 'War'] }), taste, false)).toBe(true);
  expect(matches(title('A', { styles: ['spy'] }), taste, false)).toBe(true);
  expect(matches(title('A', { genres: ['War'] }), taste, false)).toBe(false);
});

test('styles are ignored while scores are expired', () => {
  const titles = [title('Drama', { genres: ['Drama'] }), title('War', { genres: ['War'] })];
  const styles = ['spy'] as const;
  expect(names(titles, { filters: { styles: [...styles] }, scoresExpired: true })).toEqual(['Drama', 'War']);
  expect(names(titles, { filters: { styles: [...styles] } })).toEqual([]);
  const mine = { filters: { mine: true }, scoresExpired: true };
  expect(names(titles, { ...mine, preferences: like({ styles: [...styles] }) })).toEqual(['Drama', 'War']);
  expect(names(titles, { ...mine, preferences: like({ genres: ['War'], styles: [...styles] }) })).toEqual(['War']);
});

test('filters', () => {
  const titles = [
    title('Amélie', { genres: ['Comedy'], styles: ['feel-good'], year: 2001 }),
    title('Bond', { genres: ['Action'], styles: ['spy'], year: 1995, offer: 'store', isNew: true }),
    title('Chuck', { genres: ['Action', 'Comedy'], styles: ['spy'], kind: 'series', year: null, entry: entry({ watched: true }) }),
  ];
  const by = (filters: Partial<Filters>) => names(titles, { filters });
  expect(by({ search: ' AMELIE ' })).toEqual(['Amélie']);
  expect(by({ kind: 'series' })).toEqual(['Chuck']);
  expect(by({ genres: ['Comedy', 'Action'] })).toEqual(['Amélie', 'Bond', 'Chuck']);
  expect(by({ genres: ['Comedy'], styles: ['spy'] })).toEqual(['Chuck']);
  expect(by({ from: 2000 })).toEqual(['Amélie']);
  expect(by({ from: 2005, to: 1990 })).toEqual(['Amélie', 'Bond']);
  expect(by({ hideStore: true })).toEqual(['Amélie', 'Chuck']);
  expect(by({ hideWatched: true })).toEqual(['Amélie', 'Bond']);
  expect(by({ onlyNew: true })).toEqual(['Bond']);
});

test('each view has its own titles', () => {
  const titles = [
    title('Black', { entry: entry({ onBlacklist: true, watched: true }) }),
    title('Gone', { offer: 'gone', entry: entry({ onWatchlist: true }) }),
    title('Here'),
  ];
  expect(run(titles)).toMatchObject({ total: 1, hidden: 1 });
  expect(names(titles, { filters: { hideBlacklisted: false } })).toEqual(['Black', 'Here']);
  expect(names(titles, { view: 'watchlist' })).toEqual(['Gone']);
  expect(names(titles, { view: 'watched', filters: { hideWatched: true } })).toEqual(['Black']);
  expect(run(titles, { view: 'blacklist', filters: { hideWatched: true } })).toMatchObject({ total: 1, hidden: 0 });
  expect(sizes(titles, true)).toEqual({ browse: 1, watchlist: 1, watched: 1, blacklist: 1 });
  expect(sizes(titles, false).browse).toBe(2);
});

test('is fast with 11,000 titles', () => {
  const titles = Array.from({ length: 11_000 }, (_, i) =>
    title(`Title ${i}`, { genres: ['Drama', 'War'], styles: ['spy'], scores: { imdb: (i * 7919) % 100, tmdb: 75 }, year: 1950 + (i % 75) }),
  );
  const prepared = prepare(titles, FIRST_PREFERENCES);
  const filters: Filters = { ...NO_FILTERS, search: 't', kind: 'movie', from: 1951, to: 2024, genres: ['War'], styles: ['spy'], hideStore: true, hideWatched: true, mine: true };
  const options = { view: 'browse', filters, order: { by: 'score', down: true }, preferences: like({ combine: 'or' }), scoresExpired: false } as const;
  browse(prepared, options);
  const start = performance.now();
  expect(browse(prepared, options).shown.length).toBeGreaterThan(5000);
  expect(performance.now() - start).toBeLessThan(50);
});
