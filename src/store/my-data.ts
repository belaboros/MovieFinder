import type { DatabaseSync } from 'node:sqlite';
import { NO_ENTRY, type Entry, type Stars } from '../domain/entry.ts';
import type { MyData, SavedEntry } from '../domain/my-data.ts';
import { readPreferences, type Preferences } from '../domain/preferences.ts';

type Row = Record<string, unknown>;

/** Works for a row of "entries", and for a title without one. */
export const toEntry = (row: Row): Entry => ({
  watched: row.watched === 1,
  rating: (row.rating ?? null) as Stars | null,
  onWatchlist: row.on_watchlist === 1,
  onBlacklist: row.on_blacklist === 1,
});

export interface MyTables {
  entry(id: string): Entry;
  lastChange(id: string): string | null;
  saveEntry(entry: SavedEntry): void;
  preferences(): { value: Preferences; changed: string | null };
  savePreferences(value: Preferences, changed: string | null): void;
  everything(country: Pick<MyData, 'country' | 'countryChanged'>): MyData;
}

export function myTables(db: DatabaseSync): MyTables {
  function preferences(): { value: Preferences; changed: string | null } {
    const row = db.prepare('SELECT value, changed FROM preferences WHERE id = 1').get();
    return { value: readPreferences(row && JSON.parse(String(row.value))), changed: row ? String(row.changed) : null };
  }
  return {
    entry(id) {
      const row = db.prepare('SELECT * FROM entries WHERE title_id = ?').get(id);
      return row ? toEntry(row) : NO_ENTRY;
    },
    lastChange: (id) => (db.prepare('SELECT changed FROM entries WHERE title_id = ?').get(id)?.changed ?? null) as string | null,
    saveEntry: ({ id, watched, rating, onWatchlist, onBlacklist, changed }) =>
      void db
        .prepare('INSERT OR REPLACE INTO entries VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, Number(watched), rating, Number(onWatchlist), Number(onBlacklist), changed),
    preferences,
    savePreferences: (value, changed) =>
      void db.prepare('INSERT OR REPLACE INTO preferences VALUES (1, ?, ?)').run(JSON.stringify(value), changed ?? ''),
    everything({ country, countryChanged }) {
      const { value, changed } = preferences();
      const entries = db.prepare('SELECT * FROM entries ORDER BY title_id').all();
      return {
        version: 1,
        country,
        countryChanged,
        preferences: value,
        preferencesChanged: changed || null,
        entries: entries.map((row) => ({ id: String(row.title_id), ...toEntry(row), changed: String(row.changed) })),
      };
    },
  };
}
