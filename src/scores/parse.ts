import { z } from 'zod';
import { stylesFrom } from '../domain/styles.ts';
import type { Kind, Scores, SourceId, TitleScores } from '../domain/title.ts';

const Rating = z.object({
  source: z.string(),
  value: z.number().nullish(),
  score: z.number().nullish(),
  url: z.union([z.string(), z.number()]).nullish(),
});
type Rating = z.infer<typeof Rating>;
const Item = z.object({
  ids: z.object({ tmdb: z.number().int() }),
  ratings: z.array(Rating).nullish(),
  keywords: z.array(z.object({ name: z.string() })).nullish(),
});
type Item = z.infer<typeof Item>;
export const Answer = z.array(z.unknown());

/** MDBList's names for the five scores. */
const SOURCE_OF: Record<string, SourceId> = {
  imdb: 'imdb',
  tomatoes: 'tomatometer',
  popcorn: 'popcornmeter',
  tmdb: 'tmdb',
  metacritic: 'metacritic',
};

/** `score` always runs from 0 to 100. A 0 without a value means that there is no score. */
function scoreOf({ score, value }: Rating): number | null {
  if (score === null || score === undefined || score < 0 || score > 100) return null;
  return score === 0 && value !== 0 ? null : Math.round(score);
}

function toScores(ratings: Rating[]): Scores {
  const scores: Scores = {};
  for (const rating of ratings) {
    const source = SOURCE_OF[rating.source];
    const score = scoreOf(rating);
    if (source && score !== null) scores[source] = score;
  }
  return scores;
}

function rottenTomatoesLink(ratings: Rating[]): string | null {
  const address = ratings.find((rating) => rating.source === 'tomatoes')?.url;
  if (typeof address !== 'string' || !URL.canParse(address, 'https://www.rottentomatoes.com/')) return null;
  const url = new URL(address, 'https://www.rottentomatoes.com/');
  return url.origin === 'https://www.rottentomatoes.com' && url.pathname !== '/' ? url.href : null;
}

export const keywordsOf = (item: Item) => (item.keywords ?? []).map((keyword) => keyword.name);

export function readItems(answer: unknown[], asked: number[]): Item[] {
  const wanted = new Set(asked);
  return answer.flatMap((item) => {
    const checked = Item.safeParse(item);
    return checked.success && wanted.has(checked.data.ids.tmdb) ? [checked.data] : [];
  });
}

export function toTitleScores(answer: unknown[], kind: Kind, asked: number[]): TitleScores[] {
  return readItems(answer, asked).map((item) => ({
    kind,
    tmdbId: item.ids.tmdb,
    scores: toScores(item.ratings ?? []),
    styles: stylesFrom(keywordsOf(item)),
    rottenTomatoes: rottenTomatoesLink(item.ratings ?? []),
  }));
}
