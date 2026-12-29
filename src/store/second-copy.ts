import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Entry, Stars } from '../domain/entry.ts';
import type { MyData, SavedEntry } from '../domain/my-data.ts';
import { readPreferences } from '../domain/preferences.ts';

export interface SecondCopy {
  /** Nothing when there is no copy, or when it cannot be read. A damaged one is set aside. */
  read(): MyData | null;
  write(data: MyData): void;
}

const isStars = (value: unknown): value is Stars => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 5;

function readEntry(given: unknown): SavedEntry | null {
  const value = (given ?? {}) as Partial<Record<keyof SavedEntry, unknown>>;
  const { id, changed, rating } = value;
  if (typeof id !== 'string' || typeof changed !== 'string') return null;
  const marks: Omit<Entry, 'rating'> = {
    watched: value.watched === true,
    onWatchlist: value.onWatchlist === true,
    onBlacklist: value.onBlacklist === true,
  };
  return { id, changed, ...marks, rating: isStars(rating) ? rating : null };
}

/** Reads what is sound. The second value tells whether something was not. */
export function parseMyData(text: string): [data: MyData, isDamaged: boolean] {
  const { version, country, preferences, preferencesChanged, entries } = JSON.parse(text);
  if (version !== 1 || !Array.isArray(entries)) throw new Error('This is not a copy of my data');
  const sound = entries.map(readEntry).filter((entry) => entry !== null);
  const data: MyData = {
    version,
    country: typeof country === 'string' ? country : null,
    preferences: readPreferences(preferences),
    preferencesChanged: typeof preferencesChanged === 'string' ? preferencesChanged : null,
    entries: sound,
  };
  return [data, sound.length < entries.length];
}

/** A readable file next to the database, in case that gets damaged. */
export function createSecondCopy(file: string, now: () => Date): SecondCopy {
  const setAside = () => renameSync(file, file.replace(/\.json$/, `-damaged-${now().toISOString().replaceAll(':', '-')}.json`));
  return {
    read() {
      if (!existsSync(file)) return null;
      try {
        const [data, isDamaged] = parseMyData(readFileSync(file, 'utf8'));
        if (isDamaged) setAside();
        return data;
      } catch {
        setAside();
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
