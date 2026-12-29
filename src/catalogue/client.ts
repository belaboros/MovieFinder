import { z, type ZodType } from 'zod';
import { requestJson, ServiceError, type Request } from '../domain/request.ts';
import type { Catalogue } from '../domain/services.ts';
import { ChangesAnswer, CountriesAnswer, explain, SearchAnswer, toCountries, toPage } from './parse.ts';

interface Options extends Pick<Request, 'fetch' | 'wait'> {
  key(): Promise<string>;
  /** Called for every request that is sent, because each one counts for the monthly limit. */
  onRequest(): void;
  baseUrl?: string | undefined;
}

const SHELVES = { included: 'apple.subscription,apple.free', store: 'apple.rent,apple.buy' };

export function createCatalogue(options: Options): Catalogue {
  const { key, onRequest, wait, baseUrl = 'https://api.movieofthenight.com/v4' } = options;
  const countedFetch: Request['fetch'] = (url, init) => {
    onRequest();
    return options.fetch(url, init);
  };

  async function get<T>(path: string, query: Record<string, string | null>, shape: ZodType<T>): Promise<T> {
    const url = new URL(baseUrl + path);
    for (const [name, value] of Object.entries(query)) if (value !== null) url.searchParams.set(name, value);
    const init = { headers: { 'X-API-Key': await key() } };
    const answer = shape.safeParse(await requestJson({ service: 'catalogue', url, init, fetch: countedFetch, wait }));
    if (!answer.success) throw new ServiceError('catalogue', 'data', `${path}: ${explain(answer.error)}`);
    return answer.data;
  }

  return {
    checkKey: async () => void (await get('/genres', {}, z.unknown())),
    countries: async () => toCountries(await get('/countries', {}, CountriesAnswer)),
    async titles(country, offer, cursor) {
      // Sorted by name, because an order that changes during the download could skip titles.
      const query = { country, catalogs: SHELVES[offer], series_granularity: 'show', order_by: 'original_title', cursor };
      const answer = await get('/shows/search/filters', query, SearchAnswer);
      return toPage(answer.shows, answer, country);
    },
    async changes(country, type, from, cursor) {
      const query = {
        country,
        catalogs: `${SHELVES.included},${SHELVES.store}`,
        change_type: type,
        item_type: 'show',
        from: String(Math.floor(from.getTime() / 1000)),
        cursor,
      };
      const answer = await get('/changes', query, ChangesAnswer);
      return toPage(Object.values(answer.shows), answer, country);
    },
  };
}
