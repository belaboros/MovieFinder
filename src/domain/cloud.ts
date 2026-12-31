import { checkVersion, isAhead, type NewerParts } from './my-data.ts';
import type { Kind, Offer, Title } from './title.ts';

/** The titles of one country, as they are kept in Google Drive. Without scores and styles (STORE-3). */
export interface CatalogueCopy {
  version: 1;
  country: string;
  refreshed: string;
  incomplete: boolean;
  titles: Title[];
}

const isText = (value: unknown): value is string => typeof value === 'string';
const textOrNull = (value: unknown) => (isText(value) ? value : null);
const numberOrNull = (value: unknown) => (Number.isInteger(value) ? Number(value) : null);
const isOffer = (value: unknown): value is Offer => ['included', 'store', 'gone'].includes(value as string);
const isKind = (value: unknown): value is Kind => ['movie', 'series'].includes(value as string);
const isName = (value: unknown): value is string => isText(value) && value !== '';

/** Takes only the known fields, so that nothing else can get in or out. */
export function toCopiedTitle(given: unknown): Title | null {
  const value = (given ?? {}) as Partial<Record<keyof Title, unknown>>;
  const { id, name, kind, offer } = value;
  if (!isName(id) || !isName(name) || !isOffer(offer) || !isKind(kind)) return null;
  return {
    id,
    kind,
    imdbId: textOrNull(value.imdbId),
    tmdbId: numberOrNull(value.tmdbId),
    name,
    year: numberOrNull(value.year),
    overview: textOrNull(value.overview) ?? '',
    genres: Array.isArray(value.genres) ? value.genres.filter(isText) : [],
    poster: textOrNull(value.poster),
    offer,
  };
}

const LOST_AT_MOST = 0.05;

/** Nobody knows how old a list from a Mac with a wrong clock is. So it counts as old, and the next refresh looks back far. */
const UNKNOWN_AGE = 30 * 24 * 60 * 60 * 1000;

export function readCatalogueCopy(text: string, now: Date): CatalogueCopy {
  const { version, country, refreshed, incomplete, titles } = (JSON.parse(text) ?? {}) as Partial<Record<keyof CatalogueCopy, unknown>>;
  checkVersion(version);
  const isSound = isText(country) && /^[a-z]{2}$/.test(country) && isText(refreshed) && !Number.isNaN(Date.parse(refreshed));
  if (!isSound || !Array.isArray(titles)) throw new Error('This is not a copy of the movie data');
  const sound = titles.map(toCopiedTitle).filter((title) => title !== null);
  if (titles.length - sound.length > titles.length * LOST_AT_MOST) throw new Error('Too many titles in the copy are damaged');
  const time = isAhead(refreshed, now) ? new Date(now.getTime() - UNKNOWN_AGE).toISOString() : refreshed;
  return { version: 1, country, refreshed: time, incomplete: incomplete === true, titles: sound };
}

/** Says which computer uses MovieFinder. */
export interface Marker {
  /** Invented by MovieFinder, one for each computer. */
  computer: string;
  name: string;
  renewed: string;
}

const LIVES_FOR = 5 * 60 * 1000;

export const isInUse = (marker: Marker | null, me: string, now: Date) =>
  marker !== null && marker.computer !== me && now.getTime() - Date.parse(marker.renewed) < LIVES_FOR;

/** From the user's own Google project. It gives access to Drive. */
export interface GoogleClient {
  id: string;
  secret: string;
}

export interface SignIn {
  /** Opens the browser and waits until the user has signed in. */
  connect(client: GoogleClient): Promise<{ account: string }>;
  /** Signs in again with the client that is already known. */
  reconnect(): Promise<{ account: string }>;
  cancel(): void;
  account(): Promise<string | null>;
  accessToken(options?: { renew: boolean }): Promise<string>;
  /** Also tells Google. The files stay in Drive. */
  disconnect(): Promise<void>;
}

export type FileName = 'my-data.json' | 'catalogue.json.gz' | 'in-use.json';
/** Changes with the content of a file, and is given by Google. */
export type Versions = Partial<Record<FileName, string>>;

export interface DriveFiles {
  /** One request for all files. Empty files do not count. */
  versions(): Promise<Versions>;
  read(name: FileName): Promise<{ content: Buffer; version: string } | null>;
  /** Resolves when Google has confirmed the content. */
  write(name: FileName, content: Buffer): Promise<{ version: string }>;
  notes(name: FileName): Promise<Notes>;
  /** Changes notes on a file. That creates no version of its content. */
  note(name: FileName, notes: Record<string, string | null>): Promise<Notes>;
}
export interface Notes {
  notes: Record<string, string>;
  /** What Google's clock says. */
  time: Date;
}

export interface InUseMarker {
  /** Marks this computer as the one that uses MovieFinder, or tells which other one does. */
  claim(): Promise<Marker | null>;
  takeOver(): Promise<void>;
  /** This computer no longer uses MovieFinder. */
  release(): Promise<void>;
  /** Stops renewing, without telling Google. */
  stop(): void;
}

/** Kept on this Mac. */
export interface CloudState {
  /** Invented once, to tell this computer from others. */
  computer: string | null;
  /** The Mac that it was invented on. A copied data folder does not fit its new Mac. */
  mac: string | null;
  /** The versions of the files in Drive that this Mac has read or written. */
  seen: Versions;
  /** Identifies my data and the movie data as they are in Drive. Anything else is not uploaded yet. */
  sentMyData: string | null;
  sentMovieData: string | null;
  lastSynchronized: string | null;
}
export const NO_CLOUD: CloudState = { computer: null, mac: null, seen: {}, sentMyData: null, sentMovieData: null, lastSynchronized: null };

/** What the window shows about the copy in Google Drive. */
export interface CloudStatus {
  connection: 'none' | 'connected' | 'expired' | 'offline';
  account: string | null;
  /** The browser is open for the sign-in. */
  signingIn: boolean;
  running: boolean;
  lastSynchronized: string | null;
  /** Not uploaded yet. */
  waiting: { myData: boolean; movieData: boolean };
  /** The other computer that uses MovieFinder. This one must not change anything then. */
  usedBy: string | null;
  /** Another Mac has chosen this country, and this one still shows the list of the old one. */
  countryElsewhere: string | null;
  /** Changes whenever my data was changed from outside, so that the window reads it again. */
  dataVersion: number;
  error: string | null;
}

/** What would be lost by replacing a copy. "unreadable" means that nobody can tell. */
export interface Loss extends NewerParts {
  unreadable: boolean;
}

export interface Backup {
  status(): CloudStatus;
  connect(client: GoogleClient | null): Promise<void>;
  cancelConnect(): void;
  disconnect(): Promise<void>;
  /** Checks whether another computer uses MovieFinder, and synchronizes. */
  start(): Promise<void>;
  /** Reads and merges what is newer in Drive, then uploads what is newer here. Never fails: see `error`. */
  synchronize(): Promise<void>;
  /** At the exit: also saves my data in Drive when another computer has taken over. */
  finish(): Promise<void>;
  /** What each side has that the other would lose. */
  compare(): Promise<Record<Side, Loss>>;
  /** Makes one side equal to the other. Returns what is lost, and does nothing, when that is more than was approved. */
  replace(side: Side, approved: Loss): Promise<Loss | null>;
  takeOver(): Promise<void>;
  keepCountry(): void;
  /** To be called after a change of my data or the movie data. */
  changed(): void;
  /** Ends the use on this computer. */
  leave(): Promise<void>;
}
/** The side that is replaced. */
export type Side = 'drive' | 'mac';
