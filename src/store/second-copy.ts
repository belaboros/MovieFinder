import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Entry, Stars } from '../domain/entry.ts';
import type { MyData, SavedEntry } from '../domain/my-data.ts';
import { readPreferences } from '../domain/preferences.ts';

export interface SecondCopy {
  /** Nothing when there is no copy, or when it is damaged. A damaged one is set aside. */
  read(): MyData | null;
  write(data: MyData): void;
}

const isStars = (value: unknown): value is Stars => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 5;

function readEntry(value: Partial<Record<keyof SavedEntry, unknown>>): SavedEntry {
  const { id, changed, rating } = value;
  if (typeof id !== 'string' || typeof changed !== 'string') throw new Error('An entry has no title or time');
  const marks: Omit<Entry, 'rating'> = {
    watched: value.watched === true,
    onWatchlist: value.onWatchlist === true,
    onBlacklist: value.onBlacklist === true,
  };
  return { id, changed, ...marks, rating: isStars(rating) ? rating : null };
}

export function parseMyData(text: string): MyData {
  const { version, country, preferences, preferencesChanged, entries } = JSON.parse(text);
  if (version !== 1 || !Array.isArray(entries)) throw new Error('This is not a copy of my data');
  return {
    version,
    country: typeof country === 'string' ? country : null,
    preferences: readPreferences(preferences),
    preferencesChanged: typeof preferencesChanged === 'string' ? preferencesChanged : null,
    entries: entries.map(readEntry),
  };
}

/** A readable file next to the database, in case that gets damaged. */
export function createSecondCopy(file: string, now: () => Date): SecondCopy {
  return {
    read() {
      if (!existsSync(file)) return null;
      try {
        return parseMyData(readFileSync(file, 'utf8'));
      } catch {
        renameSync(file, file.replace(/\.json$/, `-damaged-${now().toISOString().replaceAll(':', '-')}.json`));
        return null;
      }
    },
    write(data) {
      // First a new file and then a new name, so that a crash cannot leave half a copy.
      writeFileSync(`${file}.new`, JSON.stringify(data, null, 1), { mode: 0o600 });
      renameSync(`${file}.new`, file);
    },
  };
}
