import { KEYS, startStandIn, type StandIn } from '../../tests/stand-in/server.ts';
import { createScores } from './client.ts';
import { toTitleScores } from './parse.ts';

let service: StandIn;
const onRequest = vi.fn();
const onKeywords = vi.fn();
const onProblem = vi.fn();
const client = (key = KEYS.scores) =>
  createScores({ key: async () => key, onRequest, onKeywords, onProblem, fetch, wait: async () => {}, baseUrl: service.scoresUrl });

beforeEach(async () => {
  service = await startStandIn();
  vi.clearAllMocks();
});
afterEach(() => service.close());

test('asks for a batch of movies and reads the five scores', async () => {
  expect(await client().scores('movie', [1001, 1002])).toEqual([
    {
      kind: 'movie',
      tmdbId: 1001,
      scores: { imdb: 81, metacritic: 81, tomatometer: 81, tmdb: 81 },
      styles: ['space'],
      rottenTomatoes: 'https://www.rottentomatoes.com/m/invented',
    },
    expect.objectContaining({ tmdbId: 1002, styles: [] }),
  ]);
  expect(service.requests).toEqual([
    { path: '/tmdb/movie', query: {}, key: KEYS.scores, body: { ids: [1001, 1002], append_to_response: ['keyword'] } },
  ]);
  expect(onRequest).toHaveBeenCalledTimes(1);
  expect(onKeywords).toHaveBeenCalledWith({ space: 1, kiss: 1 });
});

test('asks for series under their own address', async () => {
  expect((await client().scores('series', [7]))[0]).toMatchObject({ kind: 'series', tmdbId: 7 });
  expect(service.requests[0]?.path).toBe('/tmdb/show');
});

test('refuses more than 200 titles at once, and sends nothing for none', async () => {
  await expect(client().scores('movie', Array.from({ length: 201 }, (_, i) => i))).rejects.toThrow('200');
  expect(await client().scores('movie', [])).toEqual([]);
  expect(service.requests).toEqual([]);
});

test('checks a key, and never shows it', async () => {
  await client().checkKey();
  const error = await client('WRONG-SECRET').checkKey().catch((e: Error) => e);
  expect(error).toMatchObject({ reason: 'key', service: 'scores' });
  expect(`${error}${(error as Error).stack}`).not.toContain('SECRET');
});

const item = (ratings: unknown[], id: unknown = 5) => ({ ids: { tmdb: id }, ratings, keywords: null });
const link = (url: string | null) => toTitleScores([item([{ source: 'tomatoes', score: 50, url }])], 'movie', [5])[0]?.rottenTomatoes;

test('a missing score is not a zero', () => {
  const ratings = [{ source: 'imdb', value: null, score: null }, { source: 'tmdb', value: null, score: 0 }, { source: 'tomatoes', value: 0, score: 0 }];
  expect(toTitleScores([item(ratings)], 'movie', [5])[0]?.scores).toEqual({ tomatometer: 0 });
});

test.each([
  ['https://www.rottentomatoes.com/m/x', 'https://www.rottentomatoes.com/m/x'],
  ['/tv/x', 'https://www.rottentomatoes.com/tv/x'],
  ['m/x', 'https://www.rottentomatoes.com/m/x'],
  ['https://evil.example/m/x', null],
  ['//evil.example/x', null],
  ['javascript:alert(1)', null],
  ['http://', null],
  [null, null],
])('the Rotten Tomatoes link %s becomes %s', (url, expected) => {
  expect(link(url)).toBe(expected);
});

test('ignores titles that were not asked for, and items it cannot read', () => {
  expect(toTitleScores([item([], 9), 'odd', null, item([])], 'movie', [5]).map((s) => s.tmdbId)).toEqual([5]);
});

test('ignores scores outside 0 to 100', () => {
  const ratings = [{ source: 'imdb', value: 1, score: 740 }, { source: 'tmdb', value: 7, score: 70.4 }];
  expect(toTitleScores([item(ratings)], 'movie', [5])[0]?.scores).toEqual({ tmdb: 70 });
});
