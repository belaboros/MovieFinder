import { requestJson, ServiceError, type Request } from '../domain/request.ts';
import { LARGEST_BATCH, type ScoreService } from '../domain/services.ts';
import { normalKeyword } from '../domain/styles.ts';
import { Answer, keywordsOf, readItems, toTitleScores } from './parse.ts';

interface Options extends Pick<Request, 'fetch' | 'wait'> {
  key(): Promise<string>;
  onRequest(): void;
  /** How many titles have each keyword. This shows which keywords the styles still miss. */
  onKeywords(counts: Record<string, number>): void;
  baseUrl?: string | undefined;
}

function countKeywords(lists: string[][]): Record<string, number> {
  const counts = new Map<string, number>();
  for (const list of lists) {
    for (const word of new Set(list.map(normalKeyword))) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return Object.fromEntries(counts);
}

export function createScores(options: Options): ScoreService {
  const { key, onRequest, onKeywords, wait, baseUrl = 'https://api.mdblist.com' } = options;
  const fetch: Request['fetch'] = (url, init) => {
    onRequest();
    return options.fetch(url, init);
  };

  async function call(path: string, init: RequestInit = {}): Promise<unknown> {
    const url = new URL(baseUrl + path);
    url.searchParams.set('apikey', await key());
    return requestJson({ service: 'scores', url, init, fetch, wait });
  }

  return {
    checkKey: async () => void (await call('/user')),
    async scores(kind, tmdbIds) {
      if (tmdbIds.length > LARGEST_BATCH) throw new Error(`At most ${LARGEST_BATCH} titles at once`);
      if (!tmdbIds.length) return [];
      const body = JSON.stringify({ ids: tmdbIds, append_to_response: ['keyword'] });
      const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body };
      const answer = Answer.safeParse(await call(`/tmdb/${kind === 'movie' ? 'movie' : 'show'}`, init));
      if (!answer.success) throw new ServiceError('scores', 'data');
      onKeywords(countKeywords(readItems(answer.data, tmdbIds).map(keywordsOf)));
      return toTitleScores(answer.data, kind, tmdbIds);
    },
  };
}
