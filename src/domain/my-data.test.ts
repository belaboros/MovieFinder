import { changeEntry, NO_ENTRY, type Entry } from './entry.ts';
import { mergeMyData, newerThan, readMyData, replaceMyData, type MyData } from './my-data.ts';
import { FIRST_PREFERENCES } from './preferences.ts';

const NOW = new Date('2027-01-10T12:00:00.000Z');
const day = (number: number) => `2027-01-0${number}T12:00:00.000Z`;
const WATCHED = changeEntry(NO_ENTRY, { mark: 'watched', on: true });
const LISTED = changeEntry(NO_ENTRY, { mark: 'watchlist', on: true });
const HORROR = { ...FIRST_PREFERENCES, genres: ['Horror'] };

const copy = (entries: Record<string, [Entry, string]> = {}, rest: Partial<MyData> = {}): MyData => ({
  version: 1,
  country: 'nl',
  countryChanged: null,
  preferences: FIRST_PREFERENCES,
  preferencesChanged: null,
  entries: Object.entries(entries).map(([id, [entry, changed]]) => ({ id, ...entry, changed })),
  ...rest,
});
const merge = (one: MyData, other: MyData) => mergeMyData(one, other, NOW).data;
const entryOf = (data: MyData, id: string) => data.entries.find((entry) => entry.id === id);

describe('mergeMyData', () => {
  test('keeps the newest change per title, whichever copy comes first (P-12)', () => {
    const one = copy({ a: [WATCHED, day(1)], b: [LISTED, day(5)], c: [WATCHED, day(2)] });
    const other = copy({ a: [LISTED, day(3)], b: [WATCHED, day(4)], d: [LISTED, day(1)] });
    const merged = merge(one, other);
    expect(merged.entries).toEqual([
      { id: 'a', ...LISTED, changed: day(3) },
      { id: 'b', ...LISTED, changed: day(5) },
      { id: 'c', ...WATCHED, changed: day(2) },
      { id: 'd', ...LISTED, changed: day(1) },
    ]);
    expect(merge(other, one)).toEqual(merged);
  });

  test('gives the same result everywhere when the times are equal', () => {
    const one = copy({ a: [WATCHED, day(1)] }, { preferences: HORROR, preferencesChanged: day(1) });
    const other = copy({ a: [LISTED, day(1)] }, { preferencesChanged: day(1) });
    expect(merge(one, other)).toEqual(merge(other, one));
  });

  test('an older copy cannot bring a removed mark back', () => {
    const merged = merge(copy({ a: [NO_ENTRY, day(5)] }), copy({ a: [WATCHED, day(4)] }));
    expect(entryOf(merged, 'a')).toMatchObject(NO_ENTRY);
  });

  test('preferences are one unit, and those of a new Mac never win', () => {
    const chosen = copy({}, { preferences: HORROR, preferencesChanged: day(1) });
    expect(merge(copy(), chosen).preferences).toEqual(HORROR);
    expect(merge(chosen, copy()).preferences).toEqual(HORROR);
    const newer = copy({}, { preferences: { ...FIRST_PREFERENCES, combine: 'or' }, preferencesChanged: day(2) });
    expect(merge(chosen, newer).preferences).toEqual({ ...FIRST_PREFERENCES, combine: 'or' });
  });

  test('the country has its own time, and a copy without a country does not count', () => {
    const old = copy({}, { country: 'nl', countryChanged: day(1), preferencesChanged: day(8) });
    const moved = copy({}, { country: 'de', countryChanged: day(2) });
    expect(merge(old, moved)).toMatchObject({ country: 'de', countryChanged: day(2), preferencesChanged: day(8) });
    expect(merge(copy({}, { country: null }), old).country).toBe('nl');
  });

  test('a time far in the future counts as now', () => {
    const wrong = copy({ a: [WATCHED, '2031-01-01T00:00:00.000Z'] });
    expect(entryOf(merge(wrong, copy()), 'a')?.changed).toBe(NOW.toISOString());
  });

  test('says which copy lacks something', () => {
    const full = copy({ a: [WATCHED, day(1)] });
    expect(mergeMyData(full, copy(), NOW)).toMatchObject({ changesMine: false, changesOther: true });
    expect(mergeMyData(copy(), full, NOW)).toMatchObject({ changesMine: true, changesOther: false });
    expect(mergeMyData(full, full, NOW)).toMatchObject({ changesMine: false, changesOther: false });
  });
});

describe('replaceMyData', () => {
  const here = copy({ a: [WATCHED, day(5)], b: [WATCHED, day(5)], c: [LISTED, day(1)] }, { preferences: HORROR, preferencesChanged: day(5) });
  const there = copy({ a: [LISTED, day(2)], c: [LISTED, day(1)], d: [LISTED, day(1)] }, { preferencesChanged: day(2) });
  const replaced = replaceMyData(here, there, NOW);

  test('has what the other copy says', () => {
    expect(replaced.preferences).toEqual(FIRST_PREFERENCES);
    expect(replaced.entries.map(({ id, changed, ...marks }) => [id, marks, changed])).toEqual([
      ['a', LISTED, NOW.toISOString()],
      ['b', NO_ENTRY, NOW.toISOString()],
      ['c', LISTED, day(1)],
      ['d', LISTED, day(1)],
    ]);
  });

  test('stays that way when an old copy comes back', () => {
    expect(merge(replaced, here)).toEqual(replaced);
    expect(merge(replaced, there)).toEqual(replaced);
  });
});

test('newerThan counts only newer and different changes', () => {
  const one = copy({ a: [WATCHED, day(5)], b: [WATCHED, day(5)], c: [LISTED, day(1)], d: [LISTED, day(1)], e: [NO_ENTRY, day(5)] });
  const other = copy({ a: [LISTED, day(2)], b: [WATCHED, day(4)], c: [WATCHED, day(3)] });
  expect(newerThan(one, other)).toEqual({ titles: 2, preferences: false });
  expect(newerThan(copy({}, { country: 'de', countryChanged: day(1) }), copy())).toEqual({ titles: 0, preferences: true });
});

describe('readMyData', () => {
  test('reads what is sound, and says that something was not', () => {
    const text = JSON.stringify({ ...copy({ a: [WATCHED, day(1)] }), entries: [{ id: 'a', ...WATCHED, changed: day(1) }, { id: 7 }, null, { id: 'b', changed: 'soon' }] });
    const { data, isDamaged } = readMyData(text);
    expect(data.entries).toHaveLength(1);
    expect(isDamaged).toBe(true);
  });

  test('reads a copy of version 0.3.0', () => {
    const old = { ...copy({ a: [WATCHED, day(1)] }), countryChanged: undefined };
    expect(readMyData(JSON.stringify(old))).toEqual({ data: copy({ a: [WATCHED, day(1)] }), isDamaged: false });
  });

  test('refuses another format and a newer version', () => {
    expect(() => readMyData(JSON.stringify({ ...copy(), version: 2 }))).toThrow('made by a newer version of MovieFinder');
    for (const text of ['', 'null', '[]', '{"version":1}', '{"entries":[]}']) expect(() => readMyData(text)).toThrow();
  });
});

test.each([{ preferences: 'xx' }, { preferencesChanged: 'yesterday' }, { countryChanged: 7 }])('%j counts as damage', (odd) => {
  expect(readMyData(JSON.stringify({ version: 1, entries: [], preferences: {}, ...odd })).isDamaged).toBe(true);
});
