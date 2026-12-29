import { KEYS, startStandIn, type StandIn } from '../../tests/stand-in/server.ts';
import { createCatalogue } from './client.ts';

let service: StandIn;
const onRequest = vi.fn();
const catalogue = (key = KEYS.catalogue) =>
  createCatalogue({ key: async () => key, onRequest, fetch, wait: async () => {}, baseUrl: service.catalogueUrl });

beforeEach(async () => {
  service = await startStandIn();
  onRequest.mockClear();
});
afterEach(() => service.close());

test('reads included titles', async () => {
  const page = await catalogue().titles('nl', 'included', null);
  expect(page.items).toHaveLength(20);
  expect(page.items[0]).toEqual({
    id: '1',
    kind: 'movie',
    imdbId: 'tt0000001',
    tmdbId: 1001,
    name: 'Invented movie 00001',
    year: 1971,
    overview: 'An invented story about number 1.',
    genres: ['Drama'],
    poster: 'https://posters.invalid/1.jpg?Expires=1',
    offer: 'included',
  });
  expect(page.items[1]).toMatchObject({ kind: 'series', year: 1972, tmdbId: 1002, offer: 'included' });
  expect(page.items[3]?.tmdbId).toBeNull();
  expect(service.requests).toEqual([
    {
      path: '/shows/search/filters',
      query: {
        country: 'nl',
        catalogs: 'apple.subscription,apple.free',
        series_granularity: 'show',
        order_by: 'original_title',
      },
      key: KEYS.catalogue,
      body: null,
    },
  ]);
});

test('reads titles to rent or buy, page by page', async () => {
  const pages = [];
  let cursor: string | null = null;
  do {
    const page = await catalogue().titles('nl', 'store', cursor);
    pages.push(page.items.length);
    cursor = page.next;
  } while (cursor);
  expect(pages).toEqual([20, 20, 6]); // 45 in the store, and one that is included and also for sale
  expect(service.requests.map((r) => r.query.cursor)).toEqual([undefined, '20:1', '40:1']);
  expect(service.requests[0]?.query.catalogs).toBe('apple.rent,apple.buy');
});

test('leaves out a title that it cannot read, and counts it', async () => {
  service.titles[0]!.name = null;
  const page = await catalogue().titles('nl', 'included', null);
  expect(page.skipped).toEqual([{ id: '1', problem: 'title: invalid_type' }]);
  expect(page.items).toHaveLength(19);
});

test('reads new and removed titles since a date, with their present offer', async () => {
  const [, rentOnly, gone] = service.titles.slice(22);
  service.change('removed', { ...rentOnly!, options: ['buy'] });
  service.change('removed', { ...gone!, options: ['addon'] });
  const from = new Date(Date.now() - 60_000);
  const page = await catalogue().changes('nl', 'removed', from, null);
  expect(page.items.map((t) => [t.id, t.offer])).toEqual([[rentOnly!.id, 'store'], [gone!.id, 'gone']]);
  expect(page.next).toBeNull();
  expect(service.requests[0]?.query).toEqual({
    country: 'nl',
    catalogs: 'apple.subscription,apple.free,apple.rent,apple.buy',
    change_type: 'removed',
    item_type: 'show',
    from: String(Math.floor(from.getTime() / 1000)),
  });
  expect((await catalogue().changes('nl', 'new', from, null)).items).toEqual([]);
});

test('lists only the countries where Apple TV is covered', async () => {
  expect(await catalogue().countries()).toEqual([{ code: 'at', name: 'Austria' }, { code: 'nl', name: 'Netherlands' }]);
});

test('counts every request, also the repeated ones', async () => {
  service.fail({ path: '/genres', status: 503, times: 2 });
  await catalogue().checkKey();
  expect(onRequest).toHaveBeenCalledTimes(3);
});

test('refuses a wrong key', async () => {
  await expect(catalogue('wrong-key').checkKey()).rejects.toMatchObject({ reason: 'key', service: 'catalogue' });
});

test.each(['{"shows":"none"}', '{"shows":[],"hasMore":true}'])('refuses the unusual answer %s', async (text) => {
  const odd = async () => new Response(text);
  const client = createCatalogue({ key: async () => 'x', onRequest, fetch: odd, wait: async () => {} });
  await expect(client.titles('nl', 'store', null)).rejects.toMatchObject({ reason: 'data' });
});
