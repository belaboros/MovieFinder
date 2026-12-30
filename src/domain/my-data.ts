import { hasMark, NO_ENTRY, type Entry, type Stars } from './entry.ts';
import { readPreferences, type Preferences } from './preferences.ts';

export interface SavedEntry extends Entry {
  id: string;
  /** When it was changed last. The newest change wins when two copies differ. */
  changed: string;
}

/** Everything that cannot be downloaded again. */
export interface MyData {
  version: 1;
  country: string | null;
  /** Missing in copies made before version 0.4.0. */
  countryChanged: string | null;
  preferences: Preferences;
  preferencesChanged: string | null;
  entries: SavedEntry[];
}

const isStars = (value: unknown): value is Stars => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 5;
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));

function readEntry(given: unknown): SavedEntry | null {
  const value = (given ?? {}) as Partial<Record<keyof SavedEntry, unknown>>;
  const { id, changed, rating } = value;
  if (typeof id !== 'string' || !isTime(changed)) return null;
  const marks: Omit<Entry, 'rating'> = {
    watched: value.watched === true,
    onWatchlist: value.onWatchlist === true,
    onBlacklist: value.onBlacklist === true,
  };
  return { id, changed, ...marks, rating: isStars(rating) ? rating : null };
}

export class NewerVersion extends Error {
  constructor() {
    super('This copy was made by a newer version of MovieFinder');
  }
}

/** For every file that MovieFinder writes. */
export function checkVersion(version: unknown): void {
  if (Number.isInteger(version) && Number(version) > 1) throw new NewerVersion();
  if (version !== 1) throw new Error('This is not a copy made by MovieFinder');
}

/** Reads what is sound, and tells whether something was not. */
export function readMyData(text: string): { data: MyData; isDamaged: boolean } {
  const { version, country, countryChanged, preferences, preferencesChanged, entries } = (JSON.parse(text) ?? {}) as Partial<Record<keyof MyData, unknown>>;
  checkVersion(version);
  if (!Array.isArray(entries)) throw new Error('This is not a copy of my data');
  const sound = entries.map(readEntry).filter((entry) => entry !== null);
  const data: MyData = {
    version: 1,
    country: typeof country === 'string' && /^[a-z]{2}$/.test(country) ? country : null,
    countryChanged: isTime(countryChanged) ? countryChanged : null,
    preferences: readPreferences(preferences),
    preferencesChanged: isTime(preferencesChanged) ? preferencesChanged : null,
    entries: sound,
  };
  const isOdd = (time: unknown) => (time ?? null) !== null && !isTime(time);
  const isDamaged = sound.length < entries.length || typeof preferences !== 'object' || isOdd(countryChanged) || isOdd(preferencesChanged);
  return { data, isDamaged };
}

/** A value with the time of its last change. */
type Timed<T> = [value: T, changed: string | null];

const DAY = 24 * 60 * 60 * 1000;

export const isAhead = (time: string, now: Date) => Date.parse(time) > now.getTime() + DAY;

/** A Mac with a wrong clock must not win for ever. */
function plausible(time: string | null, now: Date): string | null {
  return time !== null && isAhead(time, now) ? now.toISOString() : time;
}

/** The newest wins. With equal times the choice is arbitrary, but the same on every Mac. */
function newest<T>(one: Timed<T>, other: Timed<T>): Timed<T> {
  const [a, b] = [one[1] ?? '', other[1] ?? ''];
  if (a !== b) return a > b ? one : other;
  return JSON.stringify(one[0]) >= JSON.stringify(other[0]) ? one : other;
}

const marksOf = ({ watched, rating, onWatchlist, onBlacklist }: Entry): Entry => ({ watched, rating, onWatchlist, onBlacklist });
const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
const byId = (entries: SavedEntry[]) => new Map(entries.map((entry) => [entry.id, entry]));

const inOrder = (entries: SavedEntry[]) => entries.sort((a, b) => (a.id < b.id ? -1 : 1));

/** Puts the parts in a fixed order, so that equal data is also equal as text. */
function compose([country, countryChanged]: Timed<string | null>, [preferences, preferencesChanged]: Timed<Preferences>, entries: SavedEntry[]): MyData {
  const tidy = entries.map((entry) => ({ id: entry.id, ...marksOf(entry), changed: entry.changed }));
  return { version: 1, country, countryChanged, preferences: readPreferences(preferences), preferencesChanged, entries: inOrder(tidy) };
}

const countryOf = (data: MyData): Timed<string | null> => [data.country, data.countryChanged];
const preferencesOf = (data: MyData): Timed<Preferences> => [data.preferences, data.preferencesChanged];

function withPlausibleTimes(data: MyData, now: Date): MyData {
  const entries = data.entries.map((entry) => ({ ...entry, changed: plausible(entry.changed, now) ?? '' }));
  return compose([data.country, plausible(data.countryChanged, now)], [data.preferences, plausible(data.preferencesChanged, now)], entries);
}

export interface Merged {
  data: MyData;
  /** The first or the second copy lacks something. */
  changesMine: boolean;
  changesOther: boolean;
}

/** Keeps the newest change of each title, of the preferences and of the country. */
export function mergeMyData(mine: MyData, other: MyData, now: Date): Merged {
  const [a, b] = [withPlausibleTimes(mine, now), withPlausibleTimes(other, now)];
  const entries = byId(a.entries);
  for (const entry of b.entries) {
    const known = entries.get(entry.id);
    const [value, changed] = known ? newest([marksOf(known), known.changed], [marksOf(entry), entry.changed]) : [entry, entry.changed];
    entries.set(entry.id, { id: entry.id, ...value, changed: changed ?? '' });
  }
  // A copy without a country says nothing about it.
  const country = a.country && b.country ? newest(countryOf(a), countryOf(b)) : countryOf(a.country ? a : b);
  const data = compose(country, newest(preferencesOf(a), preferencesOf(b)), [...entries.values()]);
  const same = (copy: MyData) => isSame(data, compose(countryOf(copy), preferencesOf(copy), copy.entries));
  return { data, changesMine: !same(mine), changesOther: !same(other) };
}

/** A time that is later than both. */
export function later(than: string | null, now: Date): string {
  return new Date(Math.max(now.getTime(), Date.parse(than ?? '') + 1 || 0)).toISOString();
}

/** What `by` says, with times that also win when an older copy of `old` comes back. */
export function replaceMyData(old: MyData, by: MyData, now: Date): MyData {
  function replace<T>([value, changed]: Timed<T>, [before, last]: Timed<T>): Timed<T> {
    return isSame(value, before) || (changed ?? '') > (last ?? '') ? [value, (changed ?? '') > (last ?? '') ? changed : last] : [value, later(last, now)];
  }
  const entries = byId(by.entries);
  for (const was of old.entries) {
    const is = entries.get(was.id);
    const [marks, changed] = replace<Entry>([is ? marksOf(is) : NO_ENTRY, is?.changed ?? null], [marksOf(was), was.changed]);
    entries.set(was.id, { id: was.id, ...marks, changed: changed ?? '' });
  }
  return compose(replace(countryOf(by), countryOf(old)), replace(preferencesOf(by), preferencesOf(old)), [...entries.values()]);
}

export interface NewerParts {
  titles: number;
  /** The country counts as a preference. */
  preferences: boolean;
}

/** What the first copy has that is newer than in the other. */
export function newerThan(one: MyData, other: MyData): NewerParts {
  const known = byId(other.entries);
  const isNewer = (entry: SavedEntry) => {
    const theirs = known.get(entry.id);
    if (!theirs) return hasMark(entry);
    return entry.changed > theirs.changed && !isSame(marksOf(entry), marksOf(theirs));
  };
  function differs<T>([value, changed]: Timed<T>, [theirs, last]: Timed<T>): boolean {
    return (changed ?? '') > (last ?? '') && !isSame(value, theirs);
  }
  return {
    titles: one.entries.filter(isNewer).length,
    preferences: differs(preferencesOf(one), preferencesOf(other)) || differs(countryOf(one), countryOf(other)),
  };
}
