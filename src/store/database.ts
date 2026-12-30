import { existsSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { NO_CLOUD, toCopiedTitle } from '../domain/cloud.ts';
import { later, mergeMyData, type MyData } from '../domain/my-data.ts';
import { NO_JOB, type Store, type SyncState, type TitleDetails } from '../domain/services.ts';
import type { ListedTitle } from '../domain/title-list.ts';
import type { Title } from '../domain/title.ts';
import { myTables, toEntry, type MyTables } from './my-data.ts';
import { STEPS } from './schema.ts';
import { createSecondCopy, type SecondCopy } from './second-copy.ts';

const SCORES_LIVE_FOR = 7 * 24 * 60 * 60 * 1000;
const COLUMNS = 'id, kind, imdb_id, tmdb_id, name, year, overview, genres, poster, offer';

const NOTHING_YET: SyncState = {
  country: null,
  countryChanged: null,
  countryElsewhere: null,
  cloud: NO_CLOUD,
  job: null,
  step: null,
  phase: 0,
  cursor: null,
  jobStarted: null,
  lastRefresh: null,
  incomplete: false,
  read: 0,
  skipped: 0,
  pages: 0,
  phaseStart: { read: 0, skipped: 0 },
  restarted: false,
  listCountry: null,
  newTitles: 0,
  replace: false,
  stopped: null,
};

const DAMAGED = [11, 26]; // SQLite's codes for "corrupt" and "not a database"

/** Brings the tables of an older version up to date, all or nothing. */
function update(db: DatabaseSync, version: number): void {
  if (version === STEPS.length) return;
  db.exec(`BEGIN; ${STEPS.slice(version).join('')} PRAGMA user_version = ${STEPS.length}; COMMIT`);
}

function open(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  try {
    const version = Number(db.prepare('PRAGMA user_version').get()?.user_version);
    if (version > STEPS.length) throw new Error('This data was saved by a newer version of MovieFinder');
    if (db.prepare('PRAGMA quick_check(1)').get()?.quick_check !== 'ok') throw Object.assign(new Error(), { errcode: 11 });
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL');
    update(db, version);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function setAside(file: string, time: Date): void {
  const target = file.replace(/\.db$/, `-damaged-${time.toISOString().replaceAll(':', '-')}.db`);
  for (const end of ['', '-wal', '-shm']) if (existsSync(file + end)) renameSync(file + end, target + end);
}

function openOrStartAgain(file: string, now: () => Date): DatabaseSync {
  try {
    return open(file);
  } catch (error) {
    if (!DAMAGED.includes((error as { errcode?: number }).errcode ?? 0)) throw error;
    setAside(file, now());
    return open(file);
  }
}

type Row = Record<string, string | number | null>;

const toListedTitle = (row: Row): ListedTitle => ({
  id: String(row.id),
  kind: row.kind as ListedTitle['kind'],
  imdbId: row.imdb_id as string | null,
  tmdbId: row.tmdb_id as number | null,
  name: String(row.name),
  year: row.year as number | null,
  genres: JSON.parse(String(row.genres)) as ListedTitle['genres'],
  hasPoster: row.has_poster === 1,
  offer: row.offer as ListedTitle['offer'],
  scores: JSON.parse(String(row.scores ?? '{}')) as ListedTitle['scores'],
  styles: JSON.parse(String(row.styles ?? '[]')) as ListedTitle['styles'],
  isNew: row.is_new === 1,
  entry: toEntry(row),
});

const LIST = `
  SELECT t.id, t.kind, t.imdb_id, t.tmdb_id, t.name, t.year, t.genres, t.poster IS NOT NULL AS has_poster, t.offer, t.is_new,
    s.scores, s.styles, e.watched, e.rating, e.on_watchlist, e.on_blacklist
  FROM titles t
  LEFT JOIN scores s ON s.kind = t.kind AND s.tmdb_id = t.tmdb_id
  LEFT JOIN entries e ON e.title_id = t.id
  WHERE t.offer <> 'gone' OR e.watched OR e.on_watchlist OR e.on_blacklist`;

/** Writes the second copy shortly after a change, so that several quick changes are written once. */
function copyLater(copy: SecondCopy, data: () => ReturnType<MyTables['everything']>, log: (text: string) => void) {
  let waiting: NodeJS.Timeout | undefined;
  let isOld = false;
  function writeNow(): void {
    clearTimeout(waiting);
    waiting = undefined;
    if (!isOld) return;
    try {
      copy.write(data());
      isOld = false;
    } catch (error) {
      log(`The second copy of my data could not be written: ${(error as Error).message}`);
    }
  }
  function soon(): void {
    isOld = true;
    waiting ??= setTimeout(writeNow, 1000).unref();
  }
  return { soon, now: writeNow };
}

/** The movie data and my data on this Mac. A damaged file is set aside, never deleted. */
export function openStore(file: string, now: () => Date, log: (text: string) => void = () => {}): Store {
  const db = openOrStartAgain(file, now);
  const mine = myTables(db);
  const secondCopy = createSecondCopy(join(dirname(file), 'my-data.json'), now);
  const copy = copyLater(secondCopy, myData, log);
  const byName = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

  function inOneStep<T>(work: () => T): T {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function state(): SyncState {
    const row = db.prepare('SELECT value FROM state WHERE id = 1').get();
    return { ...NOTHING_YET, ...(row ? (JSON.parse(String(row.value)) as Partial<SyncState>) : {}) };
  }
  function saveState(change: Partial<SyncState>): void {
    const before = state();
    const isMoved = change.country !== undefined && change.country !== before.country;
    const moved = { countryChanged: later(before.countryElsewhere?.changed ?? before.countryChanged, now()), countryElsewhere: null };
    db.prepare('INSERT OR REPLACE INTO state VALUES (1, ?)').run(JSON.stringify({ ...before, ...(isMoved ? moved : {}), ...change }));
  }

  const insert = db.prepare(`INSERT OR REPLACE INTO staging (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const stage = (t: Title) =>
    insert.run(t.id, t.kind, t.imdbId, t.tmdbId, t.name, t.year, t.overview, JSON.stringify(t.genres), t.poster, t.offer);

  const IS_ADDED = `s.offer <> 'gone' AND NOT EXISTS (SELECT 1 FROM titles t WHERE t.id = s.id AND t.offer <> 'gone')`;

  /** With the country that counts, also when another Mac has chosen it. */
  function myData(): MyData {
    const { country, countryChanged, countryElsewhere: other } = state();
    return mine.everything(other ? { country: other.country, countryChanged: other.changed } : { country, countryChanged });
  }

  /** The list on the screen belongs to a country, so another one is only noted. */
  function takeOverCountry({ country, countryChanged: changed }: MyData): void {
    if (country === state().country) saveState({ countryChanged: changed, countryElsewhere: null });
    else if (country) saveState({ countryElsewhere: { country, changed } });
  }

  /** Saves only what differs. */
  function takeOver(data: MyData, known: MyData): void {
    const before = new Map(known.entries.map((entry) => [entry.id, JSON.stringify(entry)]));
    inOneStep(() => {
      data.entries.filter((entry) => before.get(entry.id) !== JSON.stringify(entry)).forEach(mine.saveEntry);
      if (data.preferencesChanged !== known.preferencesChanged) mine.savePreferences(data.preferences, data.preferencesChanged);
      takeOverCountry(data);
    });
  }

  /**
   * Takes what is newer in the second copy, which is everything after a damaged database.
   * It runs at each start, so an interrupted attempt is repeated before the copy is written again.
   */
  function restore(): void {
    const saved = secondCopy.read();
    if (!saved) return copy.soon();
    const known = myData();
    // The country of the copy comes without its list of titles, so it is left out.
    const other = { ...saved, country: known.country, countryChanged: known.countryChanged };
    const { data, changesMine, changesOther } = mergeMyData(known, other, now());
    if (changesMine) {
      takeOver(data, known);
      log('Took over newer entries or preferences from the second copy of my data');
    }
    if (changesMine || changesOther || saved.country !== known.country) copy.soon();
  }
  restore();

  const publish: Store['publish'] = (mode, { markNew, state: change = {} }) =>
    inOneStep(() => {
      const added = db.prepare(`SELECT id FROM staging s WHERE ${IS_ADDED}`).all();
      db.exec('UPDATE titles SET is_new = 0 WHERE is_new = 1');
      if (mode === 'replace') {
        db.exec(`UPDATE titles SET offer = 'gone'
          WHERE id NOT IN (SELECT id FROM staging) AND id NOT IN (SELECT id FROM unreadable)`);
      }
      db.prepare(
        `INSERT INTO titles (${COLUMNS}, first_seen)
         SELECT ${COLUMNS}, ? FROM staging WHERE offer <> 'gone' OR id IN (SELECT id FROM titles) OR id IN (SELECT title_id FROM entries)
         ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, imdb_id = excluded.imdb_id, tmdb_id = excluded.tmdb_id,
           name = excluded.name, year = excluded.year, overview = excluded.overview, genres = excluded.genres,
           poster = excluded.poster, offer = excluded.offer`,
      ).run(now().toISOString());
      const mark = db.prepare('UPDATE titles SET is_new = 1 WHERE id = ?');
      if (markNew) for (const row of added) mark.run(String(row.id));
      db.exec('DELETE FROM staging; DELETE FROM unreadable');
      saveState(change);
      return { added: added.length };
    });

  return {
    state,
    saveState,
    savePage: (titles, change, unreadable = []) =>
      inOneStep(() => {
        titles.forEach(stage);
        const note = db.prepare('INSERT OR IGNORE INTO unreadable VALUES (?)');
        for (const id of unreadable) note.run(id);
        saveState(change);
      }),
    publish,
    startJob: (change) =>
      inOneStep(() => {
        db.exec('DELETE FROM staging; DELETE FROM unreadable; DELETE FROM keywords');
        saveState(change);
      }),
    counts() {
      const row = db
        .prepare("SELECT (SELECT count(*) FROM staging) AS staging, (SELECT count(*) FROM titles WHERE offer <> 'gone') AS titles")
        .get();
      return { staging: Number(row?.staging), titles: Number(row?.titles) };
    },
    tmdbIds: (kind, from) =>
      db
        .prepare(`SELECT DISTINCT tmdb_id FROM ${from} WHERE kind = ? AND tmdb_id IS NOT NULL AND offer <> 'gone' ORDER BY tmdb_id`)
        .all(kind)
        .map((row) => Number(row.tmdb_id)),
    saveScores: (list) =>
      inOneStep(() => {
        const save = db.prepare('INSERT OR REPLACE INTO scores VALUES (?, ?, ?, ?, ?, ?)');
        const time = now().toISOString();
        for (const s of list) {
          save.run(s.kind, s.tmdbId, JSON.stringify(s.scores), JSON.stringify(s.styles), s.rottenTomatoes, time);
        }
      }),
    removeExpiredScores() {
      const oldest = new Date(now().getTime() - SCORES_LIVE_FOR).toISOString();
      return Number(db.prepare('DELETE FROM scores WHERE fetched_at < ?').run(oldest).changes);
    },
    hasScores: () => db.prepare('SELECT 1 FROM scores LIMIT 1').get() !== undefined,
    list: () =>
      db
        .prepare(LIST)
        .all()
        .map((row) => toListedTitle(row as Row))
        .sort((a, b) => byName.compare(a.name, b.name)),
    title(id) {
      const row = db
        .prepare(
          `SELECT t.name, t.overview, t.poster, t.imdb_id AS imdbId, s.rotten_tomatoes AS rottenTomatoes
           FROM titles t LEFT JOIN scores s ON s.kind = t.kind AND s.tmdb_id = t.tmdb_id WHERE t.id = ?`,
        )
        .get(id);
      return row ? ({ ...row } as unknown as TitleDetails) : null;
    },
    entry: mine.entry,
    saveEntry(id, entry) {
      if (!db.prepare('SELECT 1 FROM titles WHERE id = ?').get(id)) throw new Error('This title is unknown');
      mine.saveEntry({ id, ...entry, changed: later(mine.lastChange(id), now()) });
      copy.soon();
    },
    myData,
    setMyData(data, { keepOld } = { keepOld: false }) {
      const known = myData();
      if (keepOld) {
        const time = now().toISOString().replaceAll(':', '-');
        writeFileSync(join(dirname(file), `my-data-before-${time}.json`), JSON.stringify(known, null, 1), { mode: 0o600 });
      }
      takeOver(data, known);
      copy.soon();
    },
    exportCatalogue() {
      const { listCountry, lastRefresh, incomplete } = state();
      if (!listCountry || !lastRefresh || incomplete) return null;
      // A title that is gone still has a name on the user's lists.
      const rows = db.prepare("SELECT * FROM titles WHERE offer <> 'gone' OR id IN (SELECT title_id FROM entries) ORDER BY id").all();
      const read = (row: object) => {
        const { imdb_id: imdbId, tmdb_id: tmdbId, genres, ...rest } = row as Row;
        return toCopiedTitle({ ...rest, imdbId, tmdbId, genres: JSON.parse(String(genres)) as unknown });
      };
      const titles = rows.map(read).filter((title) => title !== null);
      return { version: 1, country: listCountry, refreshed: lastRefresh, incomplete, titles };
    },
    importCatalogue({ country, refreshed, titles }) {
      const { listCountry, countryChanged, countryElsewhere } = state();
      const isKnown = listCountry === country;
      inOneStep(() => {
        db.exec('DELETE FROM staging; DELETE FROM unreadable');
        titles.forEach(stage);
      });
      const { added } = publish('replace', {
        markNew: isKnown,
        state: {
          country,
          countryChanged: countryElsewhere?.country === country ? countryElsewhere.changed : countryChanged,
          countryElsewhere: null,
          listCountry: country,
          lastRefresh: refreshed,
          incomplete: false,
          stopped: null,
          ...NO_JOB, // An interrupted download would go on in the middle, without its first half.
        },
      });
      saveState({ newTitles: isKnown ? added : 0 });
    },
    preferences: () => mine.preferences().value,
    savePreferences(preferences) {
      mine.savePreferences(preferences, later(mine.preferences().changed, now()));
      copy.soon();
    },
    countRequest(service) {
      const month = now().toISOString().slice(0, 7);
      db.prepare('INSERT INTO requests VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET count = count + 1').run(service, month);
    },
    requestsThisMonth(service) {
      const month = now().toISOString().slice(0, 7);
      const row = db.prepare('SELECT count FROM requests WHERE service = ? AND month = ?').get(service, month);
      return Number(row?.count ?? 0);
    },
    saveKeywordCounts: (counts) =>
      inOneStep(() => {
        const save = db.prepare('INSERT INTO keywords VALUES (?, ?) ON CONFLICT DO UPDATE SET count = count + excluded.count');
        for (const [keyword, count] of Object.entries(counts)) save.run(keyword, count);
      }),
    close() {
      copy.now();
      db.close();
    },
  };
}
