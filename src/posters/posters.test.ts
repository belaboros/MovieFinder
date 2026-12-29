import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { temporaryFolder } from '../../tests/support/temp-folder.ts';
import { createPosters } from './posters.ts';

const REAL = 'https://cdn.movieofthenight.com';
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
  const both = await Promise.all([posters.get('1'), posters.get('1')]);
  expect(both).toEqual([1, 2].map(() => ({ type: 'image/jpeg', data: new Uint8Array(10) })));
  await posters.get('1');
  expect(fetch).toHaveBeenCalledTimes(1);
  const later = setUp(undefined, () => `${REAL}/a-new-address.jpg`);
  expect(await later.posters.get('1')).toMatchObject({ type: 'image/jpeg' });
  expect(later.fetch).not.toHaveBeenCalled();
});

test.each([null, 'http://cdn.movieofthenight.com/1.jpg', 'https://cdn.movieofthenight.com.evil.example/1.jpg', 'file:///etc/passwd', 'nonsense'])(
  'never asks for %s',
  async (address) => {
    const { posters, fetch } = setUp(undefined, () => address);
    expect(await posters.get('1')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  },
);

test('does not follow a redirect', async () => {
  const { posters, fetch } = setUp();
  await posters.get('1');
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
  expect(await posters.get('1')).toBeNull();
  expect(await posters.get('1')).toBeNull();
  expect(readdirSync(folder)).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(1);
  time += 10 * 60 * 1000;
  await posters.get('1');
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('downloads six at a time, the newest first, and never one that has left the view', async () => {
  const release: (() => void)[] = [];
  const { posters, fetch } = setUp(() => new Promise((done) => release.push(() => done(picture()))));
  const asked = () => fetch.mock.calls.map(([address]) => new URL(address).pathname.slice(1, -4));
  const ids = ['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'old', 'left', 'new'];
  const all = Promise.all(ids.map((id) => posters.get(id)));
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(6));
  posters.skip('left');
  posters.skip('a0'); // This one has begun, so it is finished.
  release.shift()?.();
  await vi.waitFor(() => expect(asked()).toEqual([...ids.slice(0, 6), 'new']));
  while (fetch.mock.calls.length < 8 || release.length) {
    release.shift()?.();
    await new Promise((done) => setTimeout(done, 1));
  }
  const found = await all;
  expect(asked()).toEqual([...ids.slice(0, 6), 'new', 'old']);
  expect(ids.filter((_, i) => found[i] === null)).toEqual(['left']);
});

test('removes the posters that were not used for the longest time', async () => {
  const { posters } = setUp(() => picture(1000), undefined, 5000);
  for (const id of ['1', '2', '3', '4']) {
    time += 1000;
    await posters.get(id);
  }
  time += 1000;
  await posters.get('1');
  await posters.get('5');
  const size = readdirSync(folder).reduce((sum, name) => sum + statSync(join(folder, name)).size, 0);
  expect(size).toBeLessThanOrEqual(4500);
  const later = setUp();
  await later.posters.get('1');
  expect(later.fetch).not.toHaveBeenCalled();
  await later.posters.get('2');
  expect(later.fetch).toHaveBeenCalledTimes(1);
});

test('a strange id cannot leave the folder', async () => {
  const { posters } = setUp();
  await posters.get('../../moviefinder.db');
  expect(readdirSync(folder)).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/)]);
});
