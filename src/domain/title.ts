import type { StyleId } from './styles.ts';

/** The five scores, in the order in which they are shown. */
export const SOURCES = [
  { id: 'imdb', label: 'IMDb' },
  { id: 'tomatometer', label: 'Tomatometer' },
  { id: 'popcornmeter', label: 'Popcornmeter' },
  { id: 'tmdb', label: 'TMDB' },
  { id: 'metacritic', label: 'Metacritic' },
] as const;
export type SourceId = (typeof SOURCES)[number]['id'];
export type Scores = Partial<Record<SourceId, number>>;

export type Kind = 'movie' | 'series';
/** "store" means to rent or buy. "gone" means no longer on Apple TV. */
export type Offer = 'included' | 'store' | 'gone';

export interface Title {
  id: string;
  kind: Kind;
  imdbId: string | null;
  tmdbId: number | null;
  name: string;
  year: number | null;
  overview: string;
  genres: string[];
  poster: string | null;
  offer: Offer;
}

/** What the score service knows about one title. Scores run from 0 to 100. */
export interface TitleScores {
  kind: Kind;
  tmdbId: number;
  scores: Scores;
  styles: StyleId[];
  rottenTomatoes: string | null;
}

export interface TitleRow extends Title {
  scores: Scores;
  styles: StyleId[];
  isNew: boolean;
}

/** A title that is included and also for sale counts as included. Paid channels inside Apple TV do not count. */
export function offerOf(types: string[]): Offer {
  if (types.includes('subscription') || types.includes('free')) return 'included';
  return types.includes('rent') || types.includes('buy') ? 'store' : 'gone';
}

export function cleanKey(text: string): string {
  const key = text.trim();
  if (!/^[A-Za-z0-9._~+/=-]{8,2000}$/.test(key)) throw new Error('This does not look like a key');
  return key;
}
