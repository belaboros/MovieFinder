import { GENRES } from './genres.ts';
import { STYLE_IDS, type StyleId } from './styles.ts';
import type { ListedTitle } from './title-list.ts';
import { SOURCES, type Scores, type SourceId } from './title.ts';

export interface Preferences {
  genres: string[];
  styles: StyleId[];
  /** `min` runs from 0 to 100 for every source. */
  scores: Record<SourceId, { on: boolean; min: number }>;
  combine: 'and' | 'or';
}

export const FIRST_PREFERENCES: Preferences = {
  genres: [],
  styles: [],
  scores: {
    imdb: { on: true, min: 70 },
    tomatometer: { on: true, min: 75 },
    popcornmeter: { on: true, min: 70 },
    tmdb: { on: true, min: 70 },
    metacritic: { on: true, min: 60 },
  },
  combine: 'and',
};

const ALL = SOURCES.map(({ id }) => id);

/** The average of the switched-on scores that exist. With every score switched off, all of them count. */
export function combinedScore(scores: Scores, preferences: Preferences): number | null {
  const on = ALL.filter((id) => preferences.scores[id].on);
  const values = (on.length ? on : ALL).map((id) => scores[id]).filter((value) => value !== undefined);
  if (!values.length) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function matchesTaste(title: ListedTitle, { genres, styles }: Preferences, scoresExpired: boolean): boolean {
  // Styles come with the scores, so they are unknown when those have expired.
  const known = scoresExpired ? [] : styles;
  if (!genres.length && !known.length) return true;
  return title.genres.some((genre) => genres.includes(genre)) || title.styles.some((style) => known.includes(style));
}

function matchesScores({ scores }: ListedTitle, preferences: Preferences): boolean {
  const results = ALL.flatMap((id) => {
    const { on, min } = preferences.scores[id];
    const score = scores[id];
    return on && score !== undefined ? [score >= min] : []; // A missing score is unknown, not too low.
  });
  if (!results.length) return true;
  return preferences.combine === 'and' ? results.every(Boolean) : results.some(Boolean);
}

export const matches = (title: ListedTitle, preferences: Preferences, scoresExpired: boolean) =>
  matchesTaste(title, preferences, scoresExpired) && matchesScores(title, preferences);

const isStyle = (style: unknown): style is StyleId => STYLE_IDS.includes(style as StyleId);
const isMinimum = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 100;

function readScores(saved: Record<string, { on?: unknown; min?: unknown } | undefined> = {}): Preferences['scores'] {
  const read = (id: SourceId) => {
    const first = FIRST_PREFERENCES.scores[id];
    const { on, min } = saved[id] ?? {};
    return { on: typeof on === 'boolean' ? on : first.on, min: isMinimum(min) ? min : first.min };
  };
  return Object.fromEntries(ALL.map((id) => [id, read(id)])) as Preferences['scores'];
}

/** Reads preferences that another version may have saved. What it does not know is dropped. */
export function readPreferences(saved: unknown): Preferences {
  const { genres, styles, scores, combine } = (saved ?? {}) as { [K in keyof Preferences]?: unknown };
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  return {
    genres: list(genres).filter((genre): genre is string => (GENRES as readonly unknown[]).includes(genre)),
    styles: list(styles).filter(isStyle),
    scores: readScores((scores ?? {}) as Parameters<typeof readScores>[0]),
    combine: combine === 'or' ? 'or' : 'and',
  };
}
