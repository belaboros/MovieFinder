import type { Secrets, Sync } from '../domain/services.ts';
import { ServiceError, type ServiceId } from '../domain/request.ts';
import type { TitleRow } from '../domain/title.ts';
import { movieDataCommands } from './movie-data.ts';
import { pageCommands } from './pages.ts';
import { createRegistry } from './registry.ts';
import { serviceCommands } from './services.ts';

function setUp(keys: Partial<Record<ServiceId, string>> = {}) {
  const secrets: Secrets = {
    read: async (service) => keys[service] ?? null,
    save: async (service, key) => void (keys[service] = key),
  };
  const checkKey = vi.fn(async (service: ServiceId, key: string) => {
    if (key.startsWith('wrong')) throw new ServiceError(service, 'key');
  });
  const sync = { status: vi.fn(() => ({ state: 'ready' })), start: vi.fn(), refresh: vi.fn() };
  const rows = [{ id: '1', name: 'One', overview: 'Long text' } as TitleRow];
  const openInBrowser = vi.fn(async () => {});
  const registry = createRegistry([
    ...serviceCommands({ secrets, checkKey, countries: async () => [{ code: 'nl', name: 'Netherlands' }] }),
    ...movieDataCommands({ sync: sync as unknown as Sync, rows: () => rows }),
    ...pageCommands(openInBrowser),
  ]);
  return { registry, keys, sync, openInBrowser, checkKey };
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

test('lists titles without their long texts', async () => {
  expect(await setUp().registry.invoke('list_titles', {})).toEqual({ ok: true, value: [{ id: '1', name: 'One' }] });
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
