import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inventTitles, KEYS, startStandIn, type StandIn, type StandInTitle } from '../../tests/stand-in/server.ts';
import { createCatalogue } from '../catalogue/client.ts';
import type { Store } from '../domain/services.ts';
import type { SyncStatus } from '../domain/sync-status.ts';
import { createScores } from '../scores/client.ts';
import { openStore } from '../store/database.ts';
import { createSync } from './engine.ts';

const DAY = 24 * 60 * 60 * 1000;
let service: StandIn;
let file: string;
let later: number; // how far the clock is ahead, in milliseconds
let store: Store;
let seen: SyncStatus[];
let log: string[];
let scoresKey: string;
const now = () => new Date(Date.now() + later);

function open() {
  store = openStore(file, now);
  const shared = { fetch, wait: async () => {} };
  const catalogue = createCatalogue({
    ...shared,
    key: async () => KEYS.catalogue,
    onRequest: () => store.countRequest('catalogue'),
    baseUrl: service.catalogueUrl,
  });
  const scores = createScores({
    ...shared,
    key: async () => scoresKey,
    onRequest: () => store.countRequest('scores'),
    onKeywords: (counts) => store.saveKeywordCounts(counts),
    baseUrl: service.scoresUrl,
  });
  return createSync({ catalogue, scores, store, now, onStatus: (s) => seen.push(s), log: (line) => log.push(line) });
}
async function begin(titles?: StandInTitle[]) {
  service = await startStandIn(titles ? { titles } : {});
  file = join(mkdtempSync(join(tmpdir(), 'moviefinder-sync-')), 'moviefinder.db');
  later = 0;
  seen = [];
  log = [];
  scoresKey = KEYS.scores;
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
  expect(store.rows()).toHaveLength(23);
  expect(store.rows().filter((r) => r.scores.imdb !== undefined)).toHaveLength(22); // one has no TMDB id
  release();
  await sync.idle();
  expect(store.rows()).toHaveLength(68);
  expect(store.rows().some((r) => r.isNew)).toBe(false);
  expect(sync.status()).toMatchObject({ state: 'ready', country: 'nl', job: null, incomplete: false, newTitles: 0, error: null, read: 69 });
  expect(sync.status().requestsLeft).toBe(1000 - 2 - 3);
  expect(seen.at(-1)).toEqual(sync.status());
});

test('continues after a stop, without asking for finished pages again', async () => {
  const undisturbed = await downloaded();
  expect(undisturbed.status().state).toBe('ready');
  const expected = store.rows();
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
  expect(store.rows()).toEqual(expected);
});

/** The held request of the crashed app would hold the new one as well, so the service starts again too. */
async function freshService() {
  store.close();
  await service.close();
  service = await startStandIn();
}

test('starts a step again when its position is refused, but only once', async () => {
  const sync = await begin();
  service.fail({ path: '/shows/search/filters', status: 400, after: 1, times: 1 });
  sync.start('nl');
  await sync.idle();
  expect(sync.status().state).toBe('ready');
  expect(store.rows()).toHaveLength(68);

  service.fail({ path: '/shows/search/filters', status: 400 });
  store.saveState({ job: 'download', phase: 0, cursor: 'old' });
  sync.resume();
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'stopped', error: { service: 'catalogue' } });
});

test('stops at the monthly limit, keeps what has arrived, and continues next month', async () => {
  let sync = await begin();
  service.fail({ path: '/shows/search/filters', status: 429, after: 3, times: 1 });
  sync.start('nl');
  await sync.idle();
  expect(sync.status()).toMatchObject({ state: 'stopped', incomplete: true, error: { reason: 'limit', service: 'catalogue' } });
  expect(store.rows()).toHaveLength(23);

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
  expect(store.rows()).toHaveLength(68);
});

test('an unfinished download of more than 31 days ago starts again', async () => {
  let sync = await begin();
  service.fail({ path: '/shows/search/filters', status: 429, after: 3, times: 1 });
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
  expect(store.rows()).toHaveLength(67);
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

  const byId = new Map(store.rows().map((r) => [r.id, r]));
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
  expect(store.rows().filter((r) => r.scores.imdb !== undefined)).toHaveLength(67);
});

test('the next refresh finds what changed during a download', async () => {
  const sync = await begin();
  const release = service.hold('/shows/search/filters', (r) => r.query.catalogs === 'apple.rent,apple.buy');
  sync.start('nl');
  await vi.waitFor(() => expect(sync.status().step).toBe('store'));
  service.change('new', added('900'));
  release();
  await sync.idle();
  expect(store.rows().some((r) => r.id === '900')).toBe(false);
  sync.refresh();
  await sync.idle();
  expect(store.rows().some((r) => r.id === '900')).toBe(true);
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
  expect(store.rows()).toHaveLength(68);
  expect(store.rows().some((r) => r.id === '900')).toBe(false);
  release();
  await sync.idle();
  expect(store.rows()).toHaveLength(68);
  expect(store.rows().some((r) => r.id === '1')).toBe(false);
  expect(sync.status()).toMatchObject({ state: 'ready', tooOld: false, newTitles: 1 });
});

test('a lost connection leaves the list as it was', async () => {
  const sync = await downloaded();
  const before = [store.rows(), store.state().lastRefresh];
  await service.close();
  sync.refresh();
  await sync.idle();
  expect([store.rows(), store.state().lastRefresh]).toEqual(before);
  expect(sync.status()).toMatchObject({ state: 'stopped', error: { reason: 'offline', service: 'catalogue' } });
});

const withBadTitles = (bad: number) => inventTitles(100).map((t, i) => (i >= 100 - bad ? { ...t, name: null } : t));

test('accepts five unreadable titles in a hundred, and logs them', async () => {
  const sync = await downloaded(withBadTitles(5).map((t) => ({ ...t, options: ['subscription'] })));
  expect(sync.status().state).toBe('ready');
  expect(store.rows()).toHaveLength(95);
  expect(log.join('\n')).toContain('5 titles could not be read');
});

test('stops at six unreadable titles in a hundred', async () => {
  const sync = await downloaded(withBadTitles(6).map((t) => ({ ...t, options: ['subscription'] })));
  expect(sync.status()).toMatchObject({ state: 'stopped', error: { reason: 'data' } });
  expect(store.rows()).toEqual([]);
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
  expect(store.rows()).toHaveLength(68);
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
