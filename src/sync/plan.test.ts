import { changesFrom } from './plan.ts';

test('a last refresh in the future, from a wrong clock, does not hide changes', () => {
  const now = new Date('2027-03-01T00:00:00Z');
  expect(changesFrom('2027-02-20T00:00:00Z', now).toISOString()).toBe('2027-02-19T00:00:00.000Z');
  expect(changesFrom('2028-01-01T00:00:00Z', now).toISOString()).toBe('2027-01-29T00:01:00.000Z');
});
