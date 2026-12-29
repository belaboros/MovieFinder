import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { temporaryFolder } from '../../tests/support/temp-folder.ts';
import { createPosters } from './posters.ts';

const REAL = 'https://cdn.movieofthenight.com';
const never = new AbortController().signal;
let folder: string;
let time: number;
beforeEach(() => {
  folder = temporaryFolder();
  time = Date.parse('2026-12-30T12:00:00Z');
});

const picture = (size = 10, type = 'image/jpeg', status = 200) =>
  new Response(new Uint8Array(size), { status, headers: { 'content-type': type } });

function setUp(answer: () => Promise<Response> | Response = () => picture(), addressOf = (id: string): string | null => `${REAL}/${id}.jpg?Expires=1`, limit?: number) {
  const fetch = vi.fn<(address: string, init: RequestInit) => Promise<Response>>(async () => answer());
  const posters = createPosters({ folder, addressOf, fetch, now: () => new Date(time), ...(limit ? { limit } : {}) });
  return { posters, fetch };
}

test('downloads a poster once, and keeps it for the next start', async () => {
  const { posters, fetch } = setUp();
  const both = await Promise.all([posters.get('1', never), posters.get('1', never)]);
  expect(both).toEqual([1, 2].map(() => ({ type: 'image/jpeg', data: new Uint8Array(10) })));
  await posters.get('1', never);
  expect(fetch).toHaveBeenCalledTimes(1);
  const later = setUp(undefined, () => `${REAL}/a-new-address.jpg`);
  expect(await later.posters.get('1', never)).toMatchObject({ type: 'image/jpeg' });
  expect(later.fetch).not.toHaveBeenCalled();
});

test.each([null, 'http://cdn.movieofthenight.com/1.jpg', 'https://cdn.movieofthenight.com.evil.example/1.jpg', 'file:///etc/passwd', 'nonsense'])(
  'never asks for %s',
  async (address) => {
    const { posters, fetch } = setUp(undefined, () => address);
    expect(await posters.get('1', never)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  },
);

test('does not follow a redirect', async () => {
  const { posters, fetch } = setUp();
  await posters.get('1', never);
  expect(fetch.mock.calls[0]?.[1].redirect).toBe('error');
});

test.each([
  ['a page', () => picture(10, 'text/html')],
  ['a drawing with scripts', () => picture(10, 'image/svg+xml')],
  ['too much', () => picture(2 * 1024 * 1024 + 1)],
  ['nothing', () => picture(0)],
  ['an expired address', () => picture(10, 'image/jpeg', 403)],
  ['no network', () => Promise.reject(new TypeError('fetch failed'))],
])('refuses %s, keeps nothing, and tries again after ten minutes', async (_name, answer) => {
  const { posters, fetch } = setUp(answer);
  expect(await posters.get('1', never)).toBeNull();
  expect(await posters.get('1', never)).toBeNull();
  expect(readdirSync(folder)).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(1);
  time += 10 * 60 * 1000;
  await posters.get('1', never);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('downloads six at a time, and never one that was cancelled while it waited', async () => {
  const release: (() => void)[] = [];
  const { posters, fetch } = setUp(() => new Promise((done) => release.push(() => done(picture()))));
  const cancel = new AbortController();
  const first = Array.from({ length: 6 }, (_, i) => posters.get(`a${i}`, never));
  const waiting = Array.from({ length: 40 }, (_, i) => posters.get(`b${i}`, cancel.signal));
  const last = posters.get('c', never);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(6));
  cancel.abort();
  release.splice(0).forEach((go) => go());
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(7));
  release.splice(0).forEach((go) => go());
  expect(await Promise.all(waiting)).toEqual(waiting.map(() => null));
  expect(await Promise.all([...first, last])).not.toContain(null);
});

test('removes the posters that were not used for the longest time', async () => {
  const { posters } = setUp(() => picture(1000), undefined, 5000);
  for (const id of ['1', '2', '3', '4']) {
    time += 1000;
    await posters.get(id, never);
  }
  time += 1000;
  await posters.get('1', never);
  await posters.get('5', never);
  const size = readdirSync(folder).reduce((sum, name) => sum + statSync(join(folder, name)).size, 0);
  expect(size).toBeLessThanOrEqual(4500);
  const later = setUp();
  await later.posters.get('1', never);
  expect(later.fetch).not.toHaveBeenCalled();
  await later.posters.get('2', never);
  expect(later.fetch).toHaveBeenCalledTimes(1);
});

test('a strange id cannot leave the folder', async () => {
  const { posters } = setUp();
  await posters.get('../../moviefinder.db', never);
  expect(readdirSync(folder)).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/)]);
});
