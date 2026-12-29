import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import type { Title, TitleScores } from '../domain/title.ts';
import { openStore } from './database.ts';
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
const names = (store: ReturnType<typeof open>) => store.rows().map((row) => row.name);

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
  expect(store.rows()).toEqual([]);
  expect(store.publish('add', { markNew: false, state: { cursor: null, lastRefresh: 'then' } })).toEqual({ added: 1 });
  expect(store.rows()).toEqual([{ ...title('1'), scores: {}, styles: [], isNew: false }]);
  expect(store.state().lastRefresh).toBe('then');
  expect(store.tmdbIds('movie', 'staging')).toEqual([]);
});

test('"add" updates and adds titles, keeps the others, and marks what is new', () => {
  const store = open();
  store.savePage([title('1'), title('2'), title('3')], {});
  store.publish('add', { markNew: false });
  store.savePage([title('2', { name: 'Renamed' }), title('3', { offer: 'gone' }), title('4'), title('5', { offer: 'gone' })], {});
  expect(store.publish('add', { markNew: true })).toEqual({ added: 1 });
  expect(store.rows().map((r) => [r.name, r.isNew])).toEqual([['Renamed', false], ['Title 1', false], ['Title 4', true]]);

  store.publish('add', { markNew: true });
  expect(store.rows().some((r) => r.isNew)).toBe(false);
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
  expect(store.rows().map((r) => [r.scores, r.styles])).toEqual([[{ imdb: 74 }, ['space']], [{}, []], [{}, []]]);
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
  expect(store.rows()).toMatchObject([{ name: 'Title 1', scores: {}, styles: [] }]);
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
  expect(store.rows()).toEqual([]);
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
