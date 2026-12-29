import { countryName, count, sinceRefresh, stepText } from './texts.ts';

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
