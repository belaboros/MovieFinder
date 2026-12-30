import { join } from 'node:path';
import { inventTitles, KEYS, startStandIn, type StandIn, type StandInTitle } from '../../tests/stand-in/server.ts';
import { createCatalogue } from '../catalogue/client.ts';
import type { Store } from '../domain/services.ts';
import { ServiceError } from '../domain/request.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import { createScores } from '../scores/client.ts';
import { openStore } from '../store/database.ts';
import { createSync } from './engine.ts';
import { temporaryFolder } from '../../tests/support/temp-folder.ts';

const DAY = 24 * 60 * 60 * 1000;
let service: StandIn;
let file: string;
let later: number; // how far the clock is ahead, in milliseconds
let store: Store;
let seen: SyncStatus[];
let log: string[];
let scoresKey: string;
let keyProblem: Error | null;
const now = () => new Date(Date.now() + later);

function open() {
  store = openStore(file, now);
  const shared = { fetch, wait: async () => {} };
  const catalogue = createCatalogue({
    ...shared,
    key: async () => {
      if (keyProblem) throw keyProblem;
      return KEYS.catalogue;
    },
    onRequest: () => store.countRequest('catalogue'),
    baseUrl: service.catalogueUrl,
  });
  const scores = createScores({
    ...shared,
    key: async () => scoresKey,
    onRequest: () => store.countRequest('scores'),
    onKeywords: (counts) => store.saveKeywordCounts(counts),
    onProblem: (text) => log.push(text),
    baseUrl: service.scoresUrl,
  });
  return createSync({ catalogue, scores, store, now, onStatus: (s) => seen.push(s), log: (line) => log.push(line) });
}
async function begin(titles?: StandInTitle[]) {
  service = await startStandIn(titles ? { titles } : {});
  file = join(temporaryFolder(), 'moviefinder.db');
  later = 0;
  seen = [];
  log = [];
  scoresKey = KEYS.scores;
  keyProblem = null;
  return open();
}
async function downloaded(titles?: StandInTitle[]) {
  const sync = await begin(titles);
  sync.start('nl');
  await sync.idle();
  service.requests.length = 0;
  return sync;
}
afterEach(async () => {
  store.close();
  await service.close();
});

const pagesAskedFor = () => service.requests.filter((r) => r.path.startsWith('/shows')).map((r) => `${r.query.catalogs?.slice(0, 10)} ${r.query.cursor ?? 'start'}`);
const added = (id: string): StandInTitle => ({ id, name: `Added ${id}`, kind: 'movie', year: 2026, options: ['subscription'], tmdbId: Number(id) });

test('downloads included titles with their scores before the rest', async () => {
  const sync = await begin();
  const release = service.hold('/shows/search/filters', (r) => r.query.catalogs === 'apple.rent,apple.buy');
  sync.start('nl');
  await vi.waitFor(() => expect(sync.status()).toMatchObject({ step: 'store', incomplete: true }));
  expect(store.list()).toHaveLength(23);
  expect(store.list().filter((r) => r.scores.imdb !== undefined)).toHaveLength(22); // one has no TMDB id
  release();
  await sync.idle();
  expect(store.list()).toHaveLength(68);
  expect(store.list().some((r) => r.isNew)).toBe(false);
  expect(sync.status()).toMatchObject({ state: 'ready', country: 'nl', job: null, incomplete: false, newTitles: 0, error: null, read: 69 });
  expect(sync.status().requestsLeft).toBe(1000 - ALL_PAGES);
  expect(seen.at(-1)).toEqual(sync.status());
});

test('continues after a stop, without asking for finished pages again', async () => {
  const undisturbed = await downloaded();
  expect(undisturbed.status().state).toBe('ready');
  const expected = store.list();
  store.close();
  await service.close();

  const sync = await begin();
  service.hold('/shows/search/filters', (r) => r.query.cursor === '20:1' && r.query.catalogs === 'apple.rent,apple.buy');
  sync.start('nl');
  await vi.waitFor(() => expect(service.requests.filter((r) => r.path.startsWith('/shows'))).toHaveLength(4));
  void sync.stop(); // The request never comes back, as in a crash.
  store.close();
  service.requests.length = 0;
  const again = open();
  expect(again.status()).toMatchObject({ state: 'stopped', incomplete: true });
  await freshService();
  const third = open();
  third.resume();
  await third.idle();
  expect(pagesAskedFor()).toEqual(['apple.rent 20:1', 'apple.rent 40:1']);
  expect(store.list()).toEqual(expected);
});

/** The held request of the crashed app would hold the new one as well, so the service starts again too. */
async function freshService() {
  store.close();
  await service.close();
  service = await startStandIn();
}

const SEARCH = '/shows/search/filters';
const STORE_PAGES = 3; // 46 titles, 20 on a page
const ALL_PAGES = 2 + STORE_PAGES;

test('tries a refused position again, then starts the step again', async () => {
  const sync = await begin();
  service.fail({ path: SEARCH, status: 400, after: 1, times: 1 });
  sync.start('nl');
  await sync.idle();
  expect(pagesAskedFor()).toHaveLength(ALL_PAGES + 1);

  const other = await reopenEmpty();
  service.fail({ path: SEARCH, status: 400, after: 3, times: 2 });
  other.start('nl');
  await other.idle();
  expect(other.status()).toMatchObject({ state: 'ready', read: 69 });
  expect(pagesAskedFor().slice(2)).toEqual([
    'apple.rent start', 'apple.rent 20:1', 'apple.rent 20:1', 'apple.rent start', 'apple.rent 20:1', 'apple.rent 40:1',
  ]);
});

/** The same service, with an empty database. */
async function reopenEmpty() {
  store.close();
  await service.close();
  return begin();
}

test('a position that stays refused does not use up the free requests', async () => {
  const sync = await begin();
  const isSecondStorePage = { path: SEARCH, status: 400 };
  service.fail({ ...isSecondStorePage, after: 3, times: 2 });
  service.fail({ ...isSecondStorePage, after: 6 });
  sync.start('nl');
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'stopped', canContinue: true, error: { reason: 'cursor' } });
  const used = service.requests.length;
  for (let hour = 0; hour < 5; hour++) {
    sync.resume();
    await sync.idle();
  }
  expect(service.requests).toHaveLength(used);
  expect(store.list()).toHaveLength(23);
});

/** Whatever goes wrong at the third page, no finished page may be asked for again. */
const PROBLEMS: { name: string; cause: () => void; byItself: boolean; reason: string }[] = [
  { name: 'busy', cause: () => service.fail({ path: SEARCH, status: 503, after: 3, times: 4 }), byItself: true, reason: 'busy' },
  { name: 'cut off', cause: () => service.fail({ path: SEARCH, status: 200, cutOff: true, after: 3, times: 4 }), byItself: true, reason: 'busy' },
  { name: 'unreadable', cause: () => service.fail({ path: SEARCH, status: 200, answer: { odd: 1 }, after: 3, times: 1 }), byItself: false, reason: 'data' },
  { name: 'refused key', cause: () => service.fail({ path: SEARCH, status: 403, after: 3, times: 1 }), byItself: false, reason: 'key' },
  { name: 'not found', cause: () => service.fail({ path: SEARCH, status: 404, after: 3, times: 1 }), byItself: false, reason: 'data' },
];
test.each(PROBLEMS)('keeps the position of a download: $name', async ({ cause, byItself, reason }) => {
  const sync = await begin();
  cause();
  sync.start('nl');
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'stopped', canContinue: true, needsFullDownload: false, error: { reason, service: 'catalogue' } });
  expect(log.join('\n')).toMatch(/shows\/search\/filters.*phase 3/);
  service.requests.length = 0;
  sync.resume();
  await sync.idle();
  expect(service.requests.length > 0).toBe(byItself);
  if (!byItself) sync.refresh(); // the button "Continue download"
  await sync.idle();
  expect(pagesAskedFor()).toEqual(['apple.rent 20:1', 'apple.rent 40:1']);
  expect(sync.status()).toMatchObject({ state: 'ready', incomplete: false, read: 69 });
  expect(store.list()).toHaveLength(68);
});

test.each([
  [new ServiceError('catalogue', 'keychain', 'denied'), 'keychain'],
  [new Error('disk full'), 'internal'],
])('keeps the position after %s', async (problem, reason) => {
  const sync = await begin();
  const release = service.hold(SEARCH, (r) => r.query.cursor === '20:1' && r.query.catalogs === 'apple.rent,apple.buy');
  sync.start('nl');
  await vi.waitFor(() => expect(store.state()).toMatchObject({ phase: 3, cursor: '20:1' }));
  keyProblem = problem;
  release();
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'stopped', canContinue: true, error: { reason } });
  keyProblem = null;
  service.requests.length = 0;
  sync.resume();
  await sync.idle();
  expect(service.requests).toEqual([]);
  sync.refresh();
  await sync.idle();
  expect(pagesAskedFor()).toEqual(['apple.rent 40:1']);
  expect(store.list()).toHaveLength(68);
});

test('stops when the service sends the same position twice', async () => {
  const sync = await begin();
  service.fail({ path: SEARCH, status: 200, answer: { shows: [], hasMore: true, nextCursor: 'again' } });
  sync.start('nl');
  await sync.idle();
  expect(sync.status().error?.reason).toBe('data');
  expect(service.requests).toHaveLength(2);
});

test('an empty answer never replaces the list', async () => {
  const sync = await downloaded();
  later = 32 * DAY;
  service.fail({ path: SEARCH, status: 200, answer: { shows: [], hasMore: false }, times: 2 });
  sync.refresh();
  await sync.idle();
  expect(store.list()).toHaveLength(68);
  expect(sync.status()).toMatchObject({ state: 'stopped', canContinue: false, needsFullDownload: true, error: { reason: 'data' } });
});

test.each([503, 500])('an outage of the scores (%i) does not waste what was read', async (status) => {
  const sync = await begin();
  service.fail({ path: '/tmdb/movie', status, times: 4 });
  sync.start('nl');
  await sync.idle();
  // The last step asks for all scores, so the ones that failed at first are there now.
  expect(store.list().filter((r) => r.scores.imdb !== undefined)).toHaveLength(67);
  expect(sync.status()).toMatchObject({ state: 'ready', scoresMissing: false, error: null });

  service.fail({ path: '/tmdb/movie', status });
  service.change('new', added('900'));
  sync.refresh();
  await sync.idle();
  expect(store.list()).toHaveLength(69);
  expect(store.list().filter((r) => r.scores.imdb !== undefined)).toHaveLength(67);
  expect(sync.status()).toMatchObject({ state: 'ready', scoresMissing: true, newTitles: 1, error: { service: 'scores' } });
});

test('a stop during the last page of a step keeps that step', async () => {
  const sync = await begin();
  const release = service.hold(SEARCH, (r) => r.query.cursor === '20:1');
  sync.start('nl');
  await vi.waitFor(() => expect(service.requests).toHaveLength(2));
  const stopped = sync.stop();
  release();
  await stopped;
  sync.resume();
  await sync.idle();
  expect(pagesAskedFor()).toHaveLength(ALL_PAGES);
});

test('going back to the old country needs no request', async () => {
  const sync = await downloaded();
  const { lastRefresh } = sync.status();
  service.fail({ path: SEARCH, status: 403, after: 1 });
  sync.start('at');
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'stopped', country: 'nl', loadingCountry: 'at', canContinue: true });
  expect(store.list()).toHaveLength(68);
  service.requests.length = 0;
  sync.start('nl');
  await sync.idle();
  expect(service.requests).toEqual([]);
  expect(sync.status()).toMatchObject({ state: 'ready', country: 'nl', loadingCountry: null, lastRefresh, canContinue: false, error: null });
});

test('changing the country keeps my entries, and shows the new list only when it is complete', async () => {
  const sync = await downloaded();
  const [first] = store.list();
  store.saveEntry(first!.id, { watched: true, rating: 3, onWatchlist: false, onBlacklist: false });
  const release = service.hold(SEARCH, (r) => r.query.country === 'at' && r.query.catalogs === 'apple.rent,apple.buy');
  sync.start('at');
  await vi.waitFor(() => expect(store.state().phase).toBeGreaterThan(0));
  expect(sync.status()).toMatchObject({ country: 'nl', loadingCountry: 'at' });
  release();
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'ready', country: 'at', loadingCountry: null });
  expect(store.entry(first!.id)).toMatchObject({ watched: true, rating: 3 });
});

test('a country with a much smaller list replaces the old one, and nothing is called new', async () => {
  const sync = await downloaded();
  service.elsewhere.at = inventTitles(10).concat(added('900'));
  sync.start('at');
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'ready', country: 'at', newTitles: 0, error: null });
  expect(store.list()).toHaveLength(11);
  expect(store.list().some(({ isNew }) => isNew)).toBe(false);
});

test('a much smaller list for the same country is refused', async () => {
  const sync = await downloaded();
  later = 32 * DAY;
  service.elsewhere.nl = inventTitles(10);
  sync.refresh();
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'stopped', error: { reason: 'data' } });
  expect(store.list()).toHaveLength(68);
});

test('going back to a half downloaded country needs no request, and says that it is incomplete', async () => {
  const sync = await begin();
  service.fail({ path: SEARCH, status: 403, after: 2 });
  sync.start('nl');
  await sync.idle();
  sync.start('at');
  await sync.idle();
  service.requests.length = 0;
  sync.start('nl');
  await sync.idle();
  expect(service.requests).toEqual([]);
  expect(sync.status()).toMatchObject({ country: 'nl', loadingCountry: null, incomplete: true, needsFullDownload: true });
});

test('downloads everything when the user asks for it after an unfinished change of country', async () => {
  const sync = await downloaded();
  service.fail({ path: SEARCH, status: 200, answer: { shows: [], hasMore: false }, times: 2 });
  sync.start('at');
  await sync.idle();
  later = 32 * DAY;
  service.requests.length = 0;
  sync.refresh();
  await sync.idle();
  expect(pagesAskedFor().length).toBeGreaterThan(2);
  expect(sync.status()).toMatchObject({ state: 'ready', country: 'nl', tooOld: false });
});

test('a failed download for another country does not mix two lists', async () => {
  const sync = await downloaded();
  service.fail({ path: SEARCH, status: 200, answer: { shows: [], hasMore: false }, times: 2 });
  sync.start('at');
  await sync.idle();
  expect(sync.status().country).toBe('nl');
  service.requests.length = 0;
  sync.refresh();
  await sync.idle();
  expect(service.requests.filter((r) => r.path === '/changes').map((r) => r.query.country)).toEqual(['nl', 'nl']);
});

test('stops at the monthly limit, keeps what has arrived, and continues next month', async () => {
  let sync = await begin();
  service.fail({ path: '/shows/search/filters', status: 429, after: 3, times: 2 });
  sync.start('nl');
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'stopped', incomplete: true, error: { reason: 'limit', service: 'catalogue' } });
  expect(store.list()).toHaveLength(23);

  service.requests.length = 0;
  store.close();
  sync = open();
  sync.resume();
  await sync.idle();
  expect(service.requests).toEqual([]);
  expect(sync.status().error?.reason).toBe('limit');

  later = 31 * DAY - 60_000;
  sync.resume();
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'ready', incomplete: false });
  expect(store.list()).toHaveLength(68);
});

test('an unfinished download of more than 31 days ago starts again', async () => {
  let sync = await begin();
  service.fail({ path: '/shows/search/filters', status: 429, after: 3, times: 2 });
  sync.start('nl');
  await sync.idle();
  service.titles.splice(0, 1);
  service.requests.length = 0;
  store.close();
  later = 32 * DAY;
  sync = open();
  sync.resume();
  await sync.idle();
  expect(pagesAskedFor()[0]).toBe('apple.subs start');
  expect(sync.status()).toMatchObject({ state: 'ready', incomplete: false });
  expect(store.list()).toHaveLength(67);
});

test('a refresh adds, changes and removes titles', async () => {
  const sync = await downloaded();
  const [first, , third] = service.titles;
  const inStore = service.titles[30]!;
  service.change('new', added('900'));
  service.change('new', { ...inStore, options: ['subscription'] });
  service.change('removed', { ...first!, options: [] });
  service.change('removed', { ...third!, options: ['buy'] });
  const started = store.state().lastRefresh;
  sync.refresh();
  await sync.idle();

  const byId = new Map(store.list().map((r) => [r.id, r]));
  expect(byId.get('900')).toMatchObject({ isNew: true, scores: { imdb: 40 } });
  expect(byId.get(inStore.id)).toMatchObject({ offer: 'included', isNew: false });
  expect(byId.has(first!.id)).toBe(false);
  expect(byId.get(third!.id)?.offer).toBe('store');
  expect(sync.status()).toMatchObject({ state: 'ready', newTitles: 1 });
  const from = service.requests.find((r) => r.path === '/changes')?.query.from;
  expect(Number(from)).toBe(Math.floor((Date.parse(started!) - DAY) / 1000));
  expect(service.requests.some((r) => r.path.startsWith('/shows'))).toBe(false);
  expect(Date.parse(store.state().lastRefresh!)).toBeGreaterThan(Date.parse(started!));
});

test('a refresh renews all scores', async () => {
  const sync = await downloaded();
  later = 8 * DAY;
  sync.tidyUp();
  expect(sync.status().scoresExpired).toBe(true);
  sync.refresh();
  await sync.idle();
  expect(sync.status().scoresExpired).toBe(false);
  expect(store.list().filter((r) => r.scores.imdb !== undefined)).toHaveLength(67);
});

test('the next refresh finds what changed during a download', async () => {
  const sync = await begin();
  const release = service.hold('/shows/search/filters', (r) => r.query.catalogs === 'apple.rent,apple.buy');
  sync.start('nl');
  await vi.waitFor(() => expect(sync.status().step).toBe('store'));
  service.change('new', added('900'));
  release();
  await sync.idle();
  expect(store.list().some((r) => r.id === '900')).toBe(false);
  sync.refresh();
  await sync.idle();
  expect(store.list().some((r) => r.id === '900')).toBe(true);
});

test('downloads everything again when the last refresh is too long ago', async () => {
  const sync = await downloaded();
  service.titles.shift();
  service.change('new', added('900'));
  later = 32 * DAY;
  expect(sync.status().tooOld).toBe(true);
  const release = service.hold('/shows/search/filters', (r) => r.query.catalogs === 'apple.rent,apple.buy');
  sync.refresh();
  await vi.waitFor(() => expect(sync.status().step).toBe('store'));
  expect(store.list()).toHaveLength(68);
  expect(store.list().some((r) => r.id === '900')).toBe(false);
  release();
  await sync.idle();
  expect(store.list()).toHaveLength(68);
  expect(store.list().some((r) => r.id === '1')).toBe(false);
  expect(sync.status()).toMatchObject({ state: 'ready', tooOld: false, newTitles: 1 });
});

test('a lost connection leaves the list as it was', async () => {
  const sync = await downloaded();
  const before = [store.list(), store.state().lastRefresh];
  await service.close();
  sync.refresh();
  await sync.idle();
  expect([store.list(), store.state().lastRefresh]).toEqual(before);
  expect(sync.status()).toMatchObject({ state: 'stopped', error: { reason: 'offline', service: 'catalogue' } });
});

const withBadTitles = (bad: number) => inventTitles(100).map((t, i) => (i >= 100 - bad ? { ...t, name: null } : t));

test('accepts five unreadable titles in a hundred, and logs them', async () => {
  const sync = await downloaded(withBadTitles(5).map((t) => ({ ...t, options: ['subscription'] })));
  expect(sync.status().state).toBe('ready');
  expect(store.list()).toHaveLength(95);
  expect(log.join('\n')).toContain('5 titles could not be read');
});

test('stops at six unreadable titles in a hundred', async () => {
  const sync = await downloaded(withBadTitles(6).map((t) => ({ ...t, options: ['subscription'] })));
  expect(sync.status()).toMatchObject({ state: 'stopped', error: { reason: 'data' } });
  expect(store.list()).toEqual([]);
});

test('runs one job at a time', async () => {
  const sync = await begin();
  sync.start('nl');
  sync.start('nl');
  sync.refresh();
  sync.resume();
  await sync.idle();
  expect(pagesAskedFor()).toHaveLength(5);
  service.requests.length = 0;
  sync.refresh();
  sync.refresh();
  await sync.idle();
  expect(service.requests.filter((r) => r.path === '/changes')).toHaveLength(2);
});

test('shows titles without scores when the key for the scores is wrong', async () => {
  const sync = await begin();
  scoresKey = 'wrong-key-1';
  sync.start('nl');
  await sync.idle();
  expect(store.list()).toHaveLength(68);
  expect(sync.status()).toMatchObject({ state: 'ready', scoresExpired: true, error: { reason: 'key', service: 'scores' } });
  expect(service.requests.filter((r) => r.path.startsWith('/tmdb'))).toHaveLength(1);
});

test('stop() ends a job after the current request', async () => {
  const sync = await begin();
  const release = service.hold('/shows/search/filters');
  sync.start('nl');
  await vi.waitFor(() => expect(service.requests).toHaveLength(1));
  const stopped = sync.stop();
  release();
  await stopped;
  expect(service.requests).toHaveLength(1);
  expect(store.state()).toMatchObject({ job: 'download', cursor: '20:1' });
});

test('a list from Google Drive gets only its scores, also after a stop', async () => {
  await downloaded();
  const copy = store.exportCatalogue()!;
  store.close();
  file = join(temporaryFolder(), 'moviefinder.db');
  const sync = open();
  service.requests.length = 0;
  const release = service.hold('/tmdb');
  expect(sync.adopt(copy)).toBe(true);
  expect(sync.adopt(copy)).toBe(false);
  expect(sync.status()).toMatchObject({ state: 'running', job: 'scores', country: 'nl' });
  void sync.stop();
  release();
  await sync.idle();
  sync.resume();
  await sync.idle();
  expect(service.requests.filter((r) => r.path.startsWith('/shows'))).toEqual([]);
  expect(sync.status()).toMatchObject({ state: 'ready', scoresExpired: false, lastRefresh: copy.refreshed });
  expect(store.list()).toHaveLength(68);
});
