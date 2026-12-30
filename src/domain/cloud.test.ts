import { isInUse, readCatalogueCopy, toCopiedTitle } from './cloud.ts';

const NOW = new Date('2027-01-10T00:00:00Z');

const title = (id: string) => ({
  id, kind: 'movie', imdbId: 'tt1', tmdbId: 1, name: `Title ${id}`, year: 2000, overview: 'About', genres: ['Drama'], poster: null, offer: 'store',
});
const write = (titles: unknown[], rest = {}) =>
  JSON.stringify({ version: 1, country: 'nl', refreshed: '2027-01-01T00:00:00.000Z', incomplete: false, titles, ...rest });
const many = Array.from({ length: 40 }, (_, i) => title(String(i)));

test('STORE-3: a copied title has no scores, styles or links', () => {
  expect(toCopiedTitle({ ...title('1'), scores: { imdb: 80 }, styles: ['dark'], rottenTomatoes: '/m/x' })).toEqual(title('1'));
});

test('reads the copy, and skips a few damaged titles', () => {
  expect(readCatalogueCopy(write([...many, { id: 'x' }, null]), NOW).titles).toHaveLength(40);
  expect(() => readCatalogueCopy(write([...many, 1, 2, 3]), NOW)).toThrow('Too many titles');
});

test('refuses another format and a newer version', () => {
  expect(() => readCatalogueCopy(write([], { version: 2 }), NOW)).toThrow('newer version');
  expect(() => readCatalogueCopy(write([], { country: '../x' }), NOW)).toThrow('not a copy');
  expect(() => readCatalogueCopy('{', NOW)).toThrow();
});

test('P-11: another computer uses MovieFinder when its marker is younger than 5 minutes', () => {
  const now = new Date('2027-01-01T12:00:00.000Z');
  const marker = (minutes: number) => ({ computer: 'other', name: 'Mac', renewed: new Date(now.getTime() - minutes * 60_000).toISOString() });
  expect(isInUse(marker(4), 'me', now)).toBe(true);
  expect(isInUse(marker(6), 'me', now)).toBe(false);
  expect(isInUse(marker(1), 'other', now)).toBe(false);
  expect(isInUse(null, 'me', now)).toBe(false);
});

test('a list from a Mac with a wrong clock counts as old', () => {
  expect(readCatalogueCopy(write([], { refreshed: '2028-05-01T00:00:00.000Z' }), NOW).refreshed).toBe('2026-12-11T00:00:00.000Z');
});
