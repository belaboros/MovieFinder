import { checkVersion } from './my-data.ts';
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

export function readCatalogueCopy(text: string): CatalogueCopy {
  const { version, country, refreshed, incomplete, titles } = JSON.parse(text) ?? {};
  checkVersion(version);
  const isSound = isText(country) && /^[a-z]{2}$/.test(country) && isText(refreshed) && !Number.isNaN(Date.parse(refreshed));
  if (!isSound || !Array.isArray(titles)) throw new Error('This is not a copy of the movie data');
  const sound = titles.map(toCopiedTitle).filter((title) => title !== null);
  if (titles.length - sound.length > titles.length * LOST_AT_MOST) throw new Error('Too many titles in the copy are damaged');
  return { version: 1, country, refreshed, incomplete: incomplete === true, titles: sound };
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

/** What the window shows about the copy in Google Drive. */
export interface CloudStatus {
  connection: 'none' | 'connected' | 'expired' | 'offline';
  account: string | null;
  running: 'reading' | 'uploading' | 'restoring' | null;
  lastSynchronized: string | null;
  /** Not uploaded yet. */
  waiting: { myData: number; movieData: boolean };
  /** The other computer that uses MovieFinder. */
  usedBy: string | null;
  error: string | null;
}
