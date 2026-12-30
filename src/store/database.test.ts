import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import type { Title, TitleScores } from '../domain/title.ts';
import { NO_ENTRY } from '../domain/entry.ts';
import { FIRST_PREFERENCES } from '../domain/preferences.ts';
import { openStore } from './database.ts';
import { VERSION_1 } from './fixtures-version-1.ts';
import { temporaryFolder } from '../../tests/support/temp-folder.ts';

let clock: Date;
let file: string;
const now = () => clock;
const open = () => openStore(file, now);

beforeEach(() => {
  clock = new Date('2026-12-29T12:00:00Z');
  file = join(temporaryFolder(), 'moviefinder.db');
});

const title = (id: string, change: Partial<Title> = {}): Title => ({
  id,
  kind: 'movie',
  imdbId: 'tt1',
  tmdbId: Number(id),
  name: `Title ${id}`,
  year: 2020,
  overview: 'About it',
  genres: ['Drama'],
  poster: null,
  offer: 'included',
  ...change,
});
const scores = (tmdbId: number, change: Partial<TitleScores> = {}): TitleScores => ({
  kind: 'movie',
  tmdbId,
  scores: { imdb: 74 },
  styles: ['space'],
  rottenTomatoes: null,
  ...change,
});
const names = (store: ReturnType<typeof open>) => store.list().map((row) => row.name);

test('saves a page together with its position', () => {
  const store = open();
  store.savePage([title('1'), title('2')], { cursor: 'page-2', read: 2 });
  store.close();
  const again = open();
  expect(again.state()).toMatchObject({ cursor: 'page-2', read: 2 });
  expect(again.tmdbIds('movie', 'staging')).toEqual([1, 2]);
});

test('saves neither the page nor the position when one title is wrong', () => {
  const store = open();
  expect(() => store.savePage([title('1'), title('2', { offer: 'nonsense' as never })], { cursor: 'x' })).toThrow();
  expect(store.tmdbIds('movie', 'staging')).toEqual([]);
  expect(store.state().cursor).toBeNull();
});

test('keeps titles aside until they are published', () => {
  const store = open();
  store.savePage([title('1')], {});
  expect(store.list()).toEqual([]);
  const listed = { id: '1', kind: 'movie', imdbId: 'tt1', tmdbId: 1, name: 'Title 1', year: 2020, genres: ['Drama'], offer: 'included' };
  expect(store.publish('add', { markNew: false, state: { cursor: null, lastRefresh: 'then' } })).toEqual({ added: 1 });
  expect(store.list()).toEqual([{ ...listed, scores: {}, styles: [], isNew: false, hasPoster: false, entry: NO_ENTRY }]);
  expect(store.state().lastRefresh).toBe('then');
  expect(store.tmdbIds('movie', 'staging')).toEqual([]);
});

test('"add" updates and adds titles, keeps the others, and marks what is new', () => {
  const store = open();
  store.savePage([title('1'), title('2'), title('3')], {});
  store.publish('add', { markNew: false });
  store.savePage([title('2', { name: 'Renamed' }), title('3', { offer: 'gone' }), title('4'), title('5', { offer: 'gone' })], {});
  expect(store.publish('add', { markNew: true })).toEqual({ added: 1 });
  expect(store.list().map((r) => [r.name, r.isNew])).toEqual([['Renamed', false], ['Title 1', false], ['Title 4', true]]);

  store.publish('add', { markNew: true });
  expect(store.list().some((r) => r.isNew)).toBe(false);
});

test('a title that comes back counts as new', () => {
  const store = open();
  store.savePage([title('1')], {});
  store.publish('add', { markNew: false });
  store.savePage([title('1', { offer: 'gone' })], {});
  store.publish('add', { markNew: true });
  store.savePage([title('1')], {});
  expect(store.publish('add', { markNew: true })).toEqual({ added: 1 });
});

test('"replace" marks missing titles as gone and does not delete them', () => {
  const store = open();
  store.savePage([title('1'), title('2')], {});
  store.publish('add', { markNew: false });
  store.savePage([title('2')], {});
  store.publish('replace', { markNew: true });
  expect(names(store)).toEqual(['Title 2']);
  store.close();
  const all = new DatabaseSync(file).prepare('SELECT id, offer FROM titles ORDER BY id').all();
  expect(all.map((row) => ({ ...row }))).toEqual([{ id: '1', offer: 'gone' }, { id: '2', offer: 'included' }]);
});

test('"replace" keeps titles that could not be read', () => {
  const store = open();
  store.savePage([title('1'), title('2'), title('3')], {});
  store.publish('add', { markNew: false });
  store.savePage([title('2')], {}, ['1']);
  expect(store.counts()).toEqual({ staging: 1, titles: 3 });
  store.publish('replace', { markNew: true });
  expect(names(store)).toEqual(['Title 1', 'Title 2']);
});

test('sorts names without regard to case, with accents in their place', () => {
  const store = open();
  store.savePage(['Zulu', 'élan', 'Echo', 'alpha', 'Title 10', 'Title 9'].map((name, i) => title(String(i + 1), { name })), {});
  store.publish('add', { markNew: false });
  expect(names(store)).toEqual(['alpha', 'Echo', 'élan', 'Title 9', 'Title 10', 'Zulu']);
});

test('joins scores by kind and TMDB id', () => {
  const store = open();
  store.savePage([title('1'), title('2', { kind: 'series', tmdbId: 1 }), title('3', { tmdbId: null })], {});
  store.publish('add', { markNew: false });
  store.saveScores([scores(1)]);
  expect(store.list().map((r) => [r.scores, r.styles])).toEqual([[{ imdb: 74 }, ['space']], [{}, []], [{}, []]]);
});

test('removes scores after seven days and keeps the titles', () => {
  const store = open();
  store.savePage([title('1')], {});
  store.publish('add', { markNew: false });
  store.saveScores([scores(1)]);
  clock = new Date('2027-01-05T12:00:00Z');
  expect(store.removeExpiredScores()).toBe(0);
  clock = new Date('2027-01-05T12:01:00Z');
  expect(store.removeExpiredScores()).toBe(1);
  expect(store.hasScores()).toBe(false);
  expect(store.list()).toMatchObject([{ name: 'Title 1', scores: {}, styles: [] }]);
});

test('counts requests per month and service', () => {
  const store = open();
  store.countRequest('catalogue');
  store.countRequest('catalogue');
  store.countRequest('scores');
  expect(store.requestsThisMonth('catalogue')).toBe(2);
  clock = new Date('2027-01-01T00:00:00Z');
  expect(store.requestsThisMonth('catalogue')).toBe(0);
});

test('adds up the keyword counts of several batches', () => {
  const store = open();
  store.saveKeywordCounts({ space: 2, kiss: 1 });
  store.saveKeywordCounts({ space: 3 });
  store.close();
  const row = new DatabaseSync(file).prepare("SELECT count FROM keywords WHERE keyword = 'space'").get();
  expect(row?.count).toBe(5);
});

test('a new job forgets what the last one had kept aside', () => {
  const store = open();
  store.savePage([title('1')], { cursor: 'x' });
  store.startJob({ job: 'refresh', cursor: null });
  expect(store.tmdbIds('movie', 'staging')).toEqual([]);
  expect(store.state()).toMatchObject({ job: 'refresh', cursor: null });
});

test('sets a damaged file aside and starts again', () => {
  writeFileSync(file, 'this is not a database, '.repeat(400));
  const store = open();
  expect(store.list()).toEqual([]);
  const damaged = readdirSync(join(file, '..')).find((name) => name.startsWith('moviefinder-damaged-'));
  expect(readFileSync(join(file, '..', damaged ?? ''), 'utf8')).toContain('this is not a database');
});

test('leaves the data of a newer version alone', () => {
  const newer = new DatabaseSync(file);
  newer.exec('PRAGMA user_version = 99; CREATE TABLE later (x)');
  newer.close();
  const before = readFileSync(file);
  expect(open).toThrow('This data was saved by a newer version of MovieFinder');
  expect(readFileSync(file).equals(before)).toBe(true);
});

/** A small database as version 0.2.0 leaves it. */
function writeVersion1(extra = ''): void {
  const db = new DatabaseSync(file);
  db.exec(`${VERSION_1}
    INSERT INTO titles VALUES ('1', 'movie', 'tt1', 1, 'One', 2020, 'Text', '["Drama"]', 'https://x.invalid/1', 'included', 0, '2026-12-29');
    INSERT INTO scores VALUES ('movie', 1, '{"imdb":74}', '["space"]', NULL, '2026-12-29T12:00:00.000Z');
    INSERT INTO state VALUES (1, '{"country":"nl","lastRefresh":"2026-12-29T12:00:00.000Z"}');
    INSERT INTO requests VALUES ('catalogue', '2026-12', 591);
    ${extra}`);
  db.close();
}

test('opens the database of version 0.2.0 with all its data', () => {
  writeVersion1();
  const store = open();
  expect(store.list()).toMatchObject([{ id: '1', scores: { imdb: 74 }, styles: ['space'], hasPoster: true, entry: NO_ENTRY }]);
  expect(store.state()).toMatchObject({ country: 'nl', lastRefresh: '2026-12-29T12:00:00.000Z' });
  expect(store.requestsThisMonth('catalogue')).toBe(591);
  store.saveEntry('1', { ...NO_ENTRY, watched: true });
  store.close();
  expect(open().entry('1').watched).toBe(true);
});

test('an update that fails halfway changes nothing', () => {
  writeVersion1('CREATE TABLE preferences (id INTEGER);'); // In the way of the second new table.
  expect(open).toThrow(/preferences already exists/);
  const db = new DatabaseSync(file);
  expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
  expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'entries'").get()).toBeUndefined();
  expect(db.prepare('SELECT count(*) AS n FROM titles').get()).toEqual({ n: 1 });
  db.close();
});

const watchlisted = { ...NO_ENTRY, onWatchlist: true };
function withTwo(): ReturnType<typeof open> {
  const store = open();
  store.savePage([title('1'), title('2')], {});
  store.publish('add', { markNew: false });
  return store;
}

test('an entry survives when its title goes and comes back', () => {
  const store = withTwo();
  store.saveEntry('1', watchlisted);
  store.savePage([title('2')], {});
  store.publish('replace', { markNew: true });
  expect(store.list()).toMatchObject([{ id: '1', offer: 'gone', entry: watchlisted }, { id: '2' }]);
  store.saveEntry('1', NO_ENTRY);
  expect(names(store)).toEqual(['Title 2']);
  store.saveEntry('1', watchlisted);
  store.savePage([title('1'), title('2')], {});
  store.publish('replace', { markNew: true });
  expect(store.list()[0]).toMatchObject({ id: '1', offer: 'included', entry: watchlisted });
});

test('refuses an entry for an unknown title', () => {
  expect(() => open().saveEntry('9', watchlisted)).toThrow('This title is unknown');
});

test('gives the long texts only for one title', () => {
  const store = withTwo();
  store.saveScores([scores(1, { rottenTomatoes: 'https://www.rottentomatoes.com/m/one' })]);
  expect(Object.keys(store.list()[0]!)).not.toContain('overview');
  expect(Object.keys(store.list()[0]!)).not.toContain('poster');
  expect(store.title('1')).toEqual({ name: 'Title 1', overview: 'About it', poster: null, imdbId: 'tt1', rottenTomatoes: 'https://www.rottentomatoes.com/m/one' });
  expect(store.title('9')).toBeNull();
});

const copyFile = () => file.replace('moviefinder.db', 'my-data.json');
const chosen = { ...FIRST_PREFERENCES, genres: ['Drama'], combine: 'or' as const };

test('my data comes back from the second copy when the database is damaged', () => {
  const store = withTwo();
  store.saveEntry('1', { ...NO_ENTRY, watched: true, rating: 4 });
  store.savePreferences(chosen);
  store.close();
  writeFileSync(file, 'not a database');
  const again = open();
  expect(again.preferences()).toEqual(chosen);
  expect(again.list()).toEqual([]);
  again.savePage([title('1')], {});
  again.publish('add', { markNew: false });
  expect(again.list()).toMatchObject([{ entry: { watched: true, rating: 4 } }]);
});

test('writes the second copy a second after a change', () => {
  vi.useFakeTimers();
  try {
    const store = withTwo();
    store.saveEntry('1', watchlisted);
    store.saveEntry('2', watchlisted);
    vi.advanceTimersByTime(1100);
    expect(JSON.parse(readFileSync(copyFile(), 'utf8')).entries).toMatchObject([{ id: '1', changed: clock.toISOString() }, { id: '2' }]);
  } finally {
    vi.useRealTimers();
  }
});

test('takes over what is newer in the second copy at each start', () => {
  const store = withTwo();
  store.saveEntry('1', watchlisted);
  store.close();
  const copy = JSON.parse(readFileSync(copyFile(), 'utf8'));
  copy.entries[0] = { ...copy.entries[0], watched: true, changed: '2026-12-29T13:00:00Z' };
  copy.entries.push({ ...copy.entries[0], id: '2', changed: '2026-12-29T13:00:00Z' });
  writeFileSync(copyFile(), JSON.stringify(copy));
  expect(['1', '2'].map((id) => open().entry(id).watched)).toEqual([true, true]);
  copy.entries[0] = { ...copy.entries[0], watched: false, changed: '2026-12-29T11:00:00Z' };
  writeFileSync(copyFile(), JSON.stringify(copy));
  expect(open().entry('1').watched).toBe(true);
});

test('an interrupted restore is repeated at the next start', () => {
  const store = withTwo();
  store.saveEntry('1', watchlisted);
  store.close();
  writeFileSync(file, 'not a database');
  const good = readFileSync(copyFile(), 'utf8');
  const save = vi.spyOn(DatabaseSync.prototype, 'prepare').mockImplementationOnce(() => {
    throw new Error('disk full');
  });
  expect(open).toThrow('disk full');
  save.mockRestore();
  expect(readFileSync(copyFile(), 'utf8')).toBe(good);
  expect(open().entry('1')).toEqual(watchlisted);
});

test('writes a missing second copy after the start', () => {
  const store = withTwo();
  store.saveEntry('1', watchlisted); // Ends without close(), as in a crash.
  open().close();
  expect(JSON.parse(readFileSync(copyFile(), 'utf8')).entries).toMatchObject([{ id: '1', onWatchlist: true }]);
});

test('a change is in the file before the answer', () => {
  const store = withTwo();
  store.saveEntry('1', watchlisted);
  const other = new DatabaseSync(file, { readOnly: true });
  expect(other.prepare('SELECT on_watchlist FROM entries').all()).toEqual([{ on_watchlist: 1 }]);
  other.close();
});

test('one bad entry in the second copy does not cost the others', () => {
  const store = withTwo();
  store.saveEntry('1', watchlisted);
  store.close();
  const copy = JSON.parse(readFileSync(copyFile(), 'utf8'));
  copy.entries.push(null, { id: 5 });
  writeFileSync(copyFile(), JSON.stringify(copy));
  writeFileSync(file, 'not a database');
  expect(open().entry('1')).toEqual(watchlisted);
  expect(readdirSync(join(file, '..')).some((name) => name.startsWith('my-data-damaged-'))).toBe(true);
});

test('sets a damaged second copy aside and starts', () => {
  writeFileSync(copyFile(), '{"version": 1, "entries": [{}]}');
  open().close();
  const kept = readdirSync(join(file, '..')).filter((name) => name.startsWith('my-data-damaged-'));
  expect(kept).toHaveLength(1);
});

test('a second copy that cannot be written does not lose the change', () => {
  const log: string[] = [];
  const store = openStore(file, now, (text) => log.push(text));
  mkdirSync(`${copyFile()}.new`); // In the way of the new file.
  store.savePreferences(chosen);
  store.close();
  expect(log).toHaveLength(1);
  expect(open().preferences()).toEqual(chosen);
});

test('drops what it does not know in saved preferences', () => {
  open().close();
  const db = new DatabaseSync(file);
  db.exec(`INSERT INTO preferences VALUES (1, '{"genres":["Drama","Opera"],"styles":["spy","loud"],"scores":{"imdb":{"on":false,"min":500},"trakt":{}},"combine":"xor"}', '')`);
  db.close();
  expect(open().preferences()).toEqual({
    ...FIRST_PREFERENCES,
    genres: ['Drama'],
    styles: ['spy'],
    scores: { ...FIRST_PREFERENCES.scores, imdb: { on: false, min: 70 } },
  });
});

describe('data from elsewhere', () => {
  const copy = (titles: Title[]) => ({ version: 1 as const, country: 'nl', refreshed: '2026-12-28T00:00:00.000Z', incomplete: false, titles });

  test('STORE-3: an exported list has no scores, and comes back complete', () => {
    const store = open();
    store.savePage([title('1'), title('2', { offer: 'store' })], { country: 'nl' });
    store.saveScores([scores(1)]);
    expect(store.exportCatalogue()).toBeNull();
    store.publish('replace', { markNew: false, state: { listCountry: 'nl', lastRefresh: '2026-12-28T00:00:00.000Z' } });
    const exported = store.exportCatalogue();
    expect(exported).toEqual(copy([title('1'), title('2', { offer: 'store' })]));
    file = join(temporaryFolder(), 'moviefinder.db');
    const other = open();
    other.importCatalogue(exported!);
    expect(other.exportCatalogue()).toEqual(exported);
    expect(other.state()).toMatchObject({ country: 'nl', listCountry: 'nl', lastRefresh: '2026-12-28T00:00:00.000Z', newTitles: 0 });
  });

  test('an interrupted download does not go on after a list was taken over', () => {
    const store = open();
    store.savePage([title('1')], { job: 'download', phase: 3, cursor: '20:1', replace: true });
    store.importCatalogue(copy([title('1'), title('2')]));
    expect(store.state()).toMatchObject({ job: null, step: null, phase: 0, cursor: null });
    expect(store.counts()).toEqual({ staging: 0, titles: 2 });
  });

  test('a newer list for the same country says what is new', () => {
    const store = open();
    store.importCatalogue(copy([title('1'), title('2')]));
    store.importCatalogue(copy([title('2'), title('3')]));
    expect(store.list().map(({ id, isNew }) => [id, isNew])).toEqual([['2', false], ['3', true]]);
    expect(store.state().newTitles).toBe(1);
  });

  test('a change is newer than the one before, also when the other Mac has a fast clock', () => {
    const store = open();
    store.importCatalogue(copy([title('1')]));
    const changed = '2026-12-29T18:00:00.000Z';
    store.setMyData({ ...store.myData(), entries: [{ id: '1', ...NO_ENTRY, watched: true, changed }] });
    store.saveEntry('1', NO_ENTRY);
    expect(store.myData().entries[0]!.changed > changed).toBe(true);
  });

  test('the country gets a time when it changes, and only then', () => {
    const store = open();
    store.saveState({ country: 'nl' });
    const { countryChanged } = store.state();
    expect(countryChanged).toBe(clock.toISOString());
    clock = new Date(clock.getTime() + 60_000);
    store.saveState({ country: 'nl', cursor: 'x' });
    expect(store.state().countryChanged).toBe(countryChanged);
  });
});
