import { FIRST_PREFERENCES } from '../domain/preferences.ts';
import { countryName, count, describePreferences, scoreText, sinceRefresh, stepText } from './texts.ts';

const now = new Date(2026, 11, 29, 9, 0);
test.each([
  [null, 'Not downloaded completely yet'],
  [new Date(2026, 11, 29, 8, 0), 'Refreshed today'],
  [new Date(2026, 11, 28, 23, 0), 'Refreshed yesterday'],
  [new Date(2026, 11, 26, 23, 0), 'Refreshed 3 days ago'],
])('the last refresh %s reads "%s"', (time, text) => {
  expect(sinceRefresh(time && time.toISOString(), now)).toBe(text);
});

test('counts read naturally', () => {
  expect(count(1, 'title')).toBe('1 title');
  expect(count(11000, 'title')).toBe('11,000 titles');
});

test('names countries and steps', () => {
  expect(countryName('nl')).toBe('Netherlands');
  expect(stepText('store')).toBe('Reading titles to rent or buy');
});

test('each score has its usual form', () => {
  expect(scoreText('imdb', 74)).toBe('7.4');
  expect(scoreText('tomatometer', 74)).toBe('74%');
  expect(scoreText('metacritic', 74)).toBe('74');
  expect(scoreText('tmdb', undefined)).toBe('None yet');
});

test('describes the preferences in one line', () => {
  expect(describePreferences(FIRST_PREFERENCES)).toBe(
    'Any genre or style. At least IMDb 7.0 and Tomatometer 75% and Popcornmeter 70% and TMDB 7.0 and Metacritic 60.',
  );
  const off = Object.fromEntries(Object.entries(FIRST_PREFERENCES.scores).map(([id, { min }]) => [id, { on: false, min }]));
  expect(describePreferences({ ...FIRST_PREFERENCES, genres: ['Science Fiction'], styles: ['spy'], scores: off as never })).toBe(
    'Sci-fi, Spy. No score limits.',
  );
});
