/** The tables of MovieFinder 0.2.0, as a fixed text. It must never follow later changes. */
export const VERSION_1 = `
  CREATE TABLE titles (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('movie', 'series')),
  imdb_id TEXT,
  tmdb_id INTEGER,
  name TEXT NOT NULL CHECK (name <> ''),
  year INTEGER,
  overview TEXT NOT NULL,
  genres TEXT NOT NULL,
  poster TEXT,
  offer TEXT NOT NULL CHECK (offer IN ('included', 'store', 'gone')), is_new INTEGER NOT NULL DEFAULT 0, first_seen TEXT NOT NULL) STRICT;
  CREATE TABLE staging (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('movie', 'series')),
  imdb_id TEXT,
  tmdb_id INTEGER,
  name TEXT NOT NULL CHECK (name <> ''),
  year INTEGER,
  overview TEXT NOT NULL,
  genres TEXT NOT NULL,
  poster TEXT,
  offer TEXT NOT NULL CHECK (offer IN ('included', 'store', 'gone'))) STRICT;
  -- Titles that a running job saw but could not read. They must not count as gone.
  CREATE TABLE unreadable (id TEXT PRIMARY KEY) STRICT;
  CREATE TABLE scores (
    kind TEXT NOT NULL,
    tmdb_id INTEGER NOT NULL,
    scores TEXT NOT NULL,
    styles TEXT NOT NULL,
    rotten_tomatoes TEXT,
    fetched_at TEXT NOT NULL,
    PRIMARY KEY (kind, tmdb_id)
  ) STRICT;
  CREATE TABLE keywords (keyword TEXT PRIMARY KEY, count INTEGER NOT NULL) STRICT;
  CREATE TABLE state (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL) STRICT;
  CREATE TABLE requests (service TEXT NOT NULL, month TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (service, month)) STRICT;
  PRAGMA user_version = 1;`;
