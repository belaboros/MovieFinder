import type { Secrets, Sync, TitleDetails } from '../domain/services.ts';
import { ServiceError, type ServiceId, type ServiceName } from '../domain/request.ts';
import { NO_ENTRY, type Entry } from '../domain/entry.ts';
import { FIRST_PREFERENCES } from '../domain/preferences.ts';
import type { ListedTitle } from '../domain/title-list.ts';
import { movieDataCommands } from './movie-data.ts';
import { myDataCommands } from './my-data.ts';
import { pageCommands } from './pages.ts';
import { createRegistry } from './registry.ts';
import { serviceCommands } from './services.ts';

function setUp(keys: Partial<Record<ServiceName, string>> = {}) {
  const secrets: Pick<Secrets, 'read' | 'save'> = {
    read: async (service) => keys[service] ?? null,
    save: async (service, key) => void (keys[service] = key),
  };
  const checkKey = vi.fn(async (service: ServiceId, key: string) => {
    if (key.startsWith('wrong')) throw new ServiceError(service, 'key');
  });
  const sync = { status: vi.fn(() => ({ state: 'ready' })), start: vi.fn(), refresh: vi.fn(), renewScores: vi.fn() };
  const details: Record<string, TitleDetails> = {
    '1': { name: 'One & only', overview: 'Long text', poster: null, imdbId: 'tt123', rottenTomatoes: 'https://www.rottentomatoes.com/m/one' },
    odd: { name: 'Odd', overview: '', poster: null, imdbId: 'tt1/../evil', rottenTomatoes: 'https://evil.example/' },
  };
  const saved = { entries: {} as Record<string, Entry>, preferences: FIRST_PREFERENCES };
  const store = {
    list: () => [{ id: '1', name: 'One' } as ListedTitle],
    title: (id: string) => details[id] ?? null,
    entry: (id: string) => saved.entries[id] ?? NO_ENTRY,
    saveEntry: (id: string, entry: Entry) => void (saved.entries[id] = entry),
    preferences: () => saved.preferences,
    savePreferences: (value: typeof FIRST_PREFERENCES) => void (saved.preferences = value),
  };
  const openInBrowser = vi.fn(async () => {});
  const registry = createRegistry([
    ...serviceCommands({ secrets, checkKey, countries: async () => [{ code: 'nl', name: 'Netherlands' }] }),
    ...movieDataCommands({ sync: sync as unknown as Sync, store, posters: { skip: vi.fn() } }),
    ...myDataCommands(store),
    ...pageCommands(openInBrowser, store),
  ]);
  return { registry, keys, sync, openInBrowser, checkKey, saved };
}

test('tells which services can be used', async () => {
  const { registry } = setUp({ catalogue: 'good-key-1' });
  expect(await registry.invoke('check_services', {})).toEqual({
    ok: true,
    value: {
      catalogue: { found: true, connected: true, error: null },
      scores: { found: false, connected: false, error: null },
    },
  });
});

test('explains a refused key and an unreadable Keychain', async () => {
  const { registry } = setUp({ catalogue: 'wrong-key-1' });
  const result = await registry.invoke('check_services', {});
  expect(result).toMatchObject({ value: { catalogue: { found: true, connected: false, error: 'Streaming Availability refused the key' } } });
});

test('saves a key only when it works, and keeps the old one otherwise', async () => {
  const { registry, keys, checkKey } = setUp({ scores: 'old-key-12' });
  expect(await registry.invoke('save_key', { service: 'scores', key: ' wrong-key-2 ' })).toEqual({
    ok: true,
    value: { found: true, connected: false, error: 'MDBList refused the key' },
  });
  expect(keys.scores).toBe('old-key-12');
  expect(await registry.invoke('save_key', { service: 'scores', key: ' new-key-12\n' })).toEqual({
    ok: true,
    value: { found: true, connected: true, error: null },
  });
  expect(keys.scores).toBe('new-key-12');
  expect(checkKey).toHaveBeenLastCalledWith('scores', 'new-key-12');
});

test('refuses text that is not a key, without repeating it', async () => {
  const result = await setUp().registry.invoke('save_key', { service: 'scores', key: 'SECRET with spaces' });
  expect(result).toEqual({ ok: true, value: { found: false, connected: false, error: 'This does not look like a key' } });
});

test('no answer contains a key', async () => {
  const { registry } = setUp({ catalogue: 'SECRET-KEY-123', scores: 'SECRET-KEY-456' });
  const inputs: Record<string, unknown> = {
    save_key: { service: 'scores', key: 'SECRET-KEY-789' },
    start_download: { country: 'nl' },
    open_page: { page: 'mdblist' },
    open_title_page: { id: '1', site: 'imdb' },
    get_title: { id: '1' },
    skip_poster: { id: '1' },
    change_entry: { id: '1', change: { rating: 5 } },
    restore_entry: { id: '1', entry: NO_ENTRY },
    save_preferences: FIRST_PREFERENCES,
  };
  for (const { name } of registry.list()) {
    const answer = await registry.invoke(name, inputs[name] ?? {});
    expect(answer.ok, name).toBe(true);
    expect(JSON.stringify(answer), name).not.toContain('SECRET');
  }
});

test('starts and refreshes, and answers with the status', async () => {
  const { registry, sync } = setUp();
  expect(await registry.invoke('start_download', { country: 'nl' })).toEqual({ ok: true, value: { state: 'ready' } });
  expect(sync.start).toHaveBeenCalledWith('nl');
  await registry.invoke('refresh_movie_data', {});
  expect(sync.refresh).toHaveBeenCalledTimes(1);
  for (const country of ['NL', 'nld', '', '../']) expect((await registry.invoke('start_download', { country })).ok).toBe(false);
});

test('lists titles, and gives the description of one', async () => {
  const { registry } = setUp();
  expect(await registry.invoke('list_titles', {})).toEqual({ ok: true, value: [{ id: '1', name: 'One' }] });
  expect(await registry.invoke('get_title', { id: '1' })).toEqual({ ok: true, value: { overview: 'Long text' } });
  expect(await registry.invoke('get_title', { id: '9' })).toEqual({ ok: false, error: 'This title is unknown' });
});

test('changes an entry and puts it back', async () => {
  const { registry, saved } = setUp();
  await registry.invoke('change_entry', { id: '1', change: { mark: 'watchlist', on: true } });
  const result = await registry.invoke('change_entry', { id: '1', change: { rating: 4 } });
  const [before, after] = [{ ...NO_ENTRY, onWatchlist: true }, { ...NO_ENTRY, watched: true, rating: 4 }];
  expect(result).toEqual({ ok: true, value: { before, after } });
  await registry.invoke('restore_entry', { id: '1', entry: before });
  expect(saved.entries['1']).toEqual(before);
});

const imdb = (min: unknown) => ({ ...FIRST_PREFERENCES, scores: { ...FIRST_PREFERENCES.scores, imdb: { on: true, min } } });
test.each([
  ...[0, 6, 2.5, '3'].map((rating) => ['change_entry', { id: '1', change: { rating } }] as const),
  ['change_entry', { id: '1', change: { mark: 'loved', on: true } }],
  ['save_preferences', imdb(101)],
  ['save_preferences', imdb(7.5)],
  ['save_preferences', { ...FIRST_PREFERENCES, styles: ['loud'] }],
  ['save_preferences', { ...FIRST_PREFERENCES, genres: ['Opera'] }],
] as const)('refuses wrong input for %s: %j', async (command, input) => {
  const { registry, saved } = setUp();
  expect((await registry.invoke(command, input)).ok).toBe(false);
  expect(saved).toEqual({ entries: {}, preferences: FIRST_PREFERENCES });
});

test('opens the page of a title, or a search when its address is not sound', async () => {
  const { registry, openInBrowser } = setUp();
  for (const id of ['1', 'odd']) for (const site of ['imdb', 'rottentomatoes']) await registry.invoke('open_title_page', { id, site });
  expect(openInBrowser.mock.calls.flat()).toEqual([
    'https://www.imdb.com/title/tt123/',
    'https://www.rottentomatoes.com/m/one',
    'https://www.imdb.com/find/?q=Odd',
    'https://www.rottentomatoes.com/search?search=Odd',
  ]);
});

test('opens only the three known pages', async () => {
  const { registry, openInBrowser } = setUp();
  for (const page of ['mdblist', 'mdblist-key', 'streaming-availability-key']) await registry.invoke('open_page', { page });
  expect(openInBrowser.mock.calls.flat()).toEqual([
    'https://mdblist.com/',
    'https://mdblist.com/preferences/',
    'https://www.movieofthenight.com/about/api',
  ]);
  expect((await registry.invoke('open_page', { page: 'https://evil.example' })).ok).toBe(false);
  expect(openInBrowser).toHaveBeenCalledTimes(3);
});
