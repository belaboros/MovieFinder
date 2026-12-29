import { z } from 'zod';
import type { Country, Page } from '../domain/services.ts';
import { offerOf, type Title } from '../domain/title.ts';

const Show = z.object({
  id: z.string().min(1),
  showType: z.enum(['movie', 'series']),
  title: z.string().min(1),
  imdbId: z.string().nullish(),
  tmdbId: z.string().nullish(),
  overview: z.string().nullish(),
  releaseYear: z.number().int().nullish(),
  firstAirYear: z.number().int().nullish(),
  genres: z.array(z.object({ name: z.string() })),
  imageSet: z.object({ verticalPoster: z.record(z.string(), z.string()).nullish() }).nullish(),
  streamingOptions: z.record(z.string(), z.array(z.object({ service: z.object({ id: z.string() }), type: z.string() }))),
});
type Show = z.infer<typeof Show>;

const More = { hasMore: z.boolean(), nextCursor: z.string().nullish() };
// Without this check, a missing position would end a download early and unnoticed.
const saysWhereToGoOn = (answer: { hasMore: boolean; nextCursor?: string | null | undefined }) =>
  !answer.hasMore || !!answer.nextCursor;
export const SearchAnswer = z.object({ shows: z.array(z.unknown()), ...More }).refine(saysWhereToGoOn);
export const ChangesAnswer = z.object({ shows: z.record(z.string(), z.unknown()), ...More }).refine(saysWhereToGoOn);
export const CountriesAnswer = z.record(
  z.string(),
  z.object({ countryCode: z.string(), name: z.string(), services: z.array(z.object({ id: z.string() })) }),
);

/** The service writes "movie/123" or "tv/123". */
function tmdbNumber(text: string | null | undefined): number | null {
  const digits = /^(?:movie|tv)\/(\d+)$/.exec(text ?? '')?.[1];
  return digits ? Number(digits) : null;
}

const imdbCode = (text: string | null | undefined) => (/^tt\d+$/.test(text ?? '') ? (text ?? null) : null);

function posterOf(show: Show): string | null {
  const address = show.imageSet?.verticalPoster?.w240;
  return address?.startsWith('https://') ? address : null;
}

function toTitle(show: Show, country: string): Title {
  const options = (show.streamingOptions[country] ?? []).filter((option) => option.service.id === 'apple');
  return {
    id: show.id,
    kind: show.showType,
    imdbId: imdbCode(show.imdbId),
    tmdbId: tmdbNumber(show.tmdbId),
    name: show.title,
    year: show.releaseYear ?? show.firstAirYear ?? null,
    overview: show.overview ?? '',
    genres: show.genres.map((genre) => genre.name),
    poster: posterOf(show),
    offer: offerOf(options.map((option) => option.type)),
  };
}

/** Names the fields that are wrong, for the log. The values are left out. */
export const explain = (error: z.ZodError) =>
  error.issues.slice(0, 3).map((issue) => `${issue.path.join('.') || 'answer'}: ${issue.code}`).join(', ');

function idOf(show: unknown): string | null {
  const id = (show as { id?: unknown } | null)?.id;
  return typeof id === 'string' ? id : null;
}

/** Each title is checked on its own, so that one odd title does not spoil a page. */
export function toPage(shows: unknown[], more: { hasMore: boolean; nextCursor?: string | null | undefined }, country: string): Page<Title> {
  const page: Page<Title> = { items: [], skipped: [], next: more.hasMore ? (more.nextCursor ?? null) : null };
  for (const show of shows) {
    const checked = Show.safeParse(show);
    if (checked.success) page.items.push(toTitle(checked.data, country));
    else page.skipped.push({ id: idOf(show), problem: explain(checked.error) });
  }
  return page;
}

export function toCountries(answer: z.infer<typeof CountriesAnswer>): Country[] {
  return Object.values(answer)
    .filter((country) => country.services.some((service) => service.id === 'apple'))
    .map((country) => ({ code: country.countryCode.toLowerCase(), name: country.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
