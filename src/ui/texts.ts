import type { Order } from '../domain/browse.ts';
import { genreLabel } from '../domain/genres.ts';
import type { Preferences } from '../domain/preferences.ts';
import type { StyleId } from '../domain/styles.ts';
import type { Step, SyncStatus } from '../domain/sync-status.ts';
import { SOURCES, type Kind, type Offer, type SourceId } from '../domain/title.ts';

export const count = (n: number, noun: string) => `${n.toLocaleString('en')} ${noun}${n === 1 ? '' : 's'}`;

const startOfDay = (time: Date) => new Date(time.getFullYear(), time.getMonth(), time.getDate()).getTime();

export function sinceRefresh(time: string | null, now: Date): string {
  if (!time) return 'Not downloaded completely yet';
  const days = Math.round((startOfDay(now) - startOfDay(new Date(time))) / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'Refreshed today';
  return days === 1 ? 'Refreshed yesterday' : `Refreshed ${days} days ago`;
}

const STEPS: Record<Step, string> = {
  included: 'Reading titles included with Apple TV',
  store: 'Reading titles to rent or buy',
  changes: 'Reading what changed',
  scores: 'Reading scores',
};
export const stepText = (step: Step | null) => (step ? STEPS[step] : 'Starting');

export const countryName = (code: string) =>
  new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase()) ?? code;

/** About how many requests a full download takes, for the store of one country. */
export const FULL_DOWNLOAD = 600;

/** The user has to look at the keys before the job can go on. */
export const needsKey = ({ error }: SyncStatus) => error?.reason === 'key' || error?.reason === 'keychain';

/** IMDb and TMDB count to 10, Rotten Tomatoes in percent, and Metacritic to 100. */
export function scoreText(source: SourceId, score: number | undefined): string {
  if (score === undefined) return 'None yet';
  if (source === 'metacritic') return String(score);
  return source === 'imdb' || source === 'tmdb' ? (score / 10).toFixed(1) : `${score}%`;
}

const STYLES: Record<StyleId, string> = {
  'slow-burning': 'Slow-burning',
  dystopian: 'Dystopian',
  'mind-bending': 'Mind-bending',
  'feel-good': 'Feel-good',
  sitcom: 'Sitcom',
  'dark-humour': 'Dark humour',
  'true-story': 'True story',
  space: 'Space',
  spy: 'Spy',
};
export const styleLabel = (style: StyleId) => STYLES[style];

export const kindLabel = (kind: Kind) => (kind === 'movie' ? 'Movie' : 'Series');
export const OFFERS: Record<Offer, { short: string; long: string }> = {
  included: { short: 'Included', long: 'Included in your Apple TV subscription' },
  store: { short: 'Rent or buy', long: 'Costs extra: rent or buy on Apple TV' },
  gone: { short: 'No longer on Apple TV', long: 'No longer on Apple TV' },
};

const DIRECTIONS: Record<Order['by'], [up: string, down: string]> = {
  score: ['Lowest first', 'Highest first'],
  year: ['Oldest first', 'Newest first'],
  title: ['A to Z', 'Z to A'],
};
export const directionText = ({ by, down }: Order) => DIRECTIONS[by][down ? 1 : 0];

export function describePreferences({ genres, styles, scores, combine }: Preferences): string {
  const taste = [...genres.map(genreLabel), ...styles.map(styleLabel)].join(', ') || 'Any genre or style';
  const limits = SOURCES.filter(({ id }) => scores[id].on).map(({ id, label }) => `${label} ${scoreText(id, scores[id].min)}`);
  return `${taste}. ${limits.length ? `At least ${limits.join(` ${combine} `)}.` : 'No score limits.'}`;
}
