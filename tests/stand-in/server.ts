import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Both data services with invented data, in the format of the real ones. */
export const KEYS = { catalogue: 'stand-in-catalogue-key', scores: 'stand-in-scores-key' };

export interface StandInTitle {
  id: string;
  name: string | null;
  kind: 'movie' | 'series';
  year: number;
  options: string[];
  tmdbId: number | null;
}
interface Change {
  type: 'new' | 'removed';
  id: string;
  time: number;
}
interface Rule {
  path: string;
  status: number;
  times?: number;
  /** Answers this many requests normally first. */
  after?: number;
  headers?: Record<string, string>;
  /** Sent instead of the usual answer. */
  answer?: unknown;
  /** Cuts the connection in the middle of the answer. */
  cutOff?: boolean;
}
export interface SeenRequest {
  path: string;
  query: Record<string, string>;
  key: string | undefined;
  body: { ids?: number[] } | null;
}

/** 23 included titles and 45 to rent or buy, with one of each special case. More with `titles`. */
export function inventTitles(count = 68): StandInTitle[] {
  const titles = Array.from({ length: count }, (_, i): StandInTitle => {
    const n = i + 1;
    const kind = i < 23 && i % 2 ? 'series' : 'movie';
    const name = `Invented ${kind} ${String(n).padStart(5, '0')}`;
    return { id: String(n), name, kind, year: 1970 + (n % 57), options: i < 23 ? ['subscription'] : ['rent', 'buy'], tmdbId: 1000 + n };
  });
  titles[1]!.options = ['subscription', 'buy'];
  titles[2]!.options = ['subscription', 'addon'];
  titles[3]!.tmdbId = null;
  return titles;
}

const SHELF: Record<string, string[]> = {
  'apple.subscription,apple.free': ['subscription', 'free'],
  'apple.rent,apple.buy': ['rent', 'buy'],
};

/** One grey dot. The answer for each poster address on this server. */
const POSTER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==',
  'base64',
);

function toShow(t: StandInTitle, country: string) {
  return {
    itemType: 'show',
    showType: t.kind,
    id: t.id,
    imdbId: `tt${t.id.padStart(7, '0')}`,
    tmdbId: t.tmdbId === null ? '' : `${t.kind === 'movie' ? 'movie' : 'tv'}/${t.tmdbId}`,
    ...(t.name === null ? {} : { title: t.name }),
    originalTitle: t.name,
    overview: `An invented story about number ${t.id}.`,
    [t.kind === 'movie' ? 'releaseYear' : 'firstAirYear']: t.year,
    genres: [{ id: 'drama', name: 'Drama' }],
    cast: [],
    rating: 70,
    imageSet: { verticalPoster: { w240: `https://posters.invalid/${t.id}.jpg?Expires=1` } },
    streamingOptions: {
      [country]: [
        ...t.options.map((type) => ({ service: { id: 'apple', name: 'Apple TV' }, type, link: 'https://tv.invalid/' })),
        { service: { id: 'netflix', name: 'Netflix' }, type: 'subscription', link: 'https://other.invalid/' },
      ],
    },
  };
}

function toScores(id: number, kind: string) {
  const score = 40 + (id % 60);
  return {
    id,
    title: 'Invented',
    ids: { tmdb: id },
    type: kind,
    ratings: [
      { source: 'imdb', value: score / 10, score, votes: 10, url: 'tt1' },
      { source: 'metacritic', value: score, score, votes: 10, url: null },
      { source: 'metacriticuser', value: 1, score: 1, votes: 10, url: null },
      { source: 'tomatoes', value: score, score, votes: 10, url: '/m/invented' },
      { source: 'popcorn', value: null, score: null, votes: null, url: null },
      { source: 'tmdb', value: score, score, votes: 10, url: null },
      { source: 'letterboxd', value: 3, score: 60, votes: 10, url: null },
    ],
    keywords: [{ id: 1, name: id % 2 ? 'space' : 'kiss' }],
  };
}

export interface StandIn {
  catalogueUrl: string;
  scoresUrl: string;
  requests: SeenRequest[];
  titles: StandInTitle[];
  /** Lists for countries that differ from the others. */
  elsewhere: Record<string, StandInTitle[]>;
  /** Records a change, which a later refresh finds. */
  change(type: Change['type'], title: StandInTitle, time?: Date): void;
  fail(rule: Rule): void;
  /** Requests to this path wait until the returned function is called. */
  hold(path: string, matches?: (request: SeenRequest) => boolean): () => void;
  /** From now on, positions given out earlier are refused. */
  forgetPositions(): void;
  close(): Promise<void>;
}

async function readBody(request: IncomingMessage): Promise<SeenRequest['body']> {
  let text = '';
  for await (const part of request) text += part;
  return text ? JSON.parse(text) : null;
}

function send(response: ServerResponse, status: number, answer: unknown, headers = {}): void {
  response.writeHead(status, { 'content-type': 'application/json', ...headers });
  response.end(JSON.stringify(answer ?? { message: 'refused' }));
}

function refuse(rule: Rule, response: ServerResponse): void {
  if (!rule.cutOff) return send(response, rule.status, rule.answer, rule.headers);
  response.writeHead(200, { 'content-length': 1000 });
  response.write('{"shows": [');
  setTimeout(() => response.destroy(), 5);
}

export async function startStandIn(options: { titles?: StandInTitle[]; port?: number } = {}): Promise<StandIn> {
  const titles = options.titles ?? inventTitles();
  const elsewhere: Record<string, StandInTitle[]> = {};
  const changes: Change[] = [];
  const requests: SeenRequest[] = [];
  const rules: (Rule & { seen: number })[] = [];
  const holds: { path: string; matches(request: SeenRequest): boolean; until: Promise<void> }[] = [];
  let edition = 1;

  function page<T>(list: T[], size: number, cursor: string | undefined) {
    const [from, given] = (cursor ?? `0:${edition}`).split(':').map(Number);
    if (given !== edition || from === undefined) return null;
    const end = from + size;
    return { items: list.slice(from, end), more: { hasMore: end < list.length, ...(end < list.length ? { nextCursor: `${end}:${edition}` } : {}) } };
  }

  function search(query: Record<string, string>) {
    const shelf = SHELF[query.catalogs ?? ''];
    if (!shelf) return null;
    const found = page((elsewhere[query.country ?? ''] ?? titles).filter((t) => t.options.some((o) => shelf.includes(o))), 20, query.cursor);
    return found && { shows: found.items.map((t) => toShow(t, query.country ?? '')), ...found.more };
  }

  function listChanges(query: Record<string, string>) {
    const from = Number(query.from);
    if (Date.now() / 1000 - from > 31 * 24 * 3600 + 60) return null;
    const found = page(changes.filter((c) => c.type === query.change_type && c.time >= from), 25, query.cursor);
    if (!found) return null;
    const shows = found.items.map((c) => toShow(titles.find((t) => t.id === c.id)!, query.country ?? ''));
    return {
      changes: found.items.map((c) => ({ changeType: c.type, showId: c.id, timestamp: c.time })),
      shows: Object.fromEntries(shows.map((s) => [s.id, s])),
      ...found.more,
    };
  }

  const country = (countryCode: string, name: string, ...ids: string[]) => ({ countryCode, name, services: ids.map((id) => ({ id })) });
  const answers: Record<string, (request: SeenRequest) => unknown> = {
    '/genres': () => [{ id: 'drama', name: 'Drama' }],
    '/countries': () => ({
      nl: country('nl', 'Netherlands', 'netflix', 'apple'),
      at: country('at', 'Austria', 'apple'),
      zz: country('zz', 'Nowhere', 'netflix'),
    }),
    '/shows/search/filters': (r) => search(r.query),
    '/changes': (r) => listChanges(r.query),
    '/user': () => ({ limits: {} }),
    '/tmdb/movie': (r) => r.body?.ids?.map((id) => toScores(id, 'movie')),
    '/tmdb/show': (r) => r.body?.ids?.map((id) => toScores(id, 'show')),
  };

  function ruleFor(path: string): Rule | undefined {
    const active = rules.filter((rule) => {
      if (rule.path !== path) return false;
      const n = rule.seen++ - (rule.after ?? 0);
      return n >= 0 && n < (rule.times ?? Infinity);
    });
    return active[0];
  }

  function refusal(request: SeenRequest): Rule | undefined {
    const wanted = /^\/(tmdb|user)/.test(request.path) ? KEYS.scores : KEYS.catalogue;
    return request.key === wanted ? ruleFor(request.path) : { path: request.path, status: 403 };
  }

  async function handle(message: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(message.url ?? '/', 'http://localhost');
    const query = Object.fromEntries(url.searchParams);
    const key = query.apikey ?? (message.headers['x-api-key'] as string | undefined);
    delete query.apikey;
    const request: SeenRequest = { path: url.pathname, query, key, body: await readBody(message) };
    requests.push(request);
    await Promise.all(holds.filter((h) => (h.path === request.path || (h.path.endsWith('/') && request.path.startsWith(h.path))) && h.matches(request)).map((h) => h.until));
    if (request.path.startsWith('/posters/')) return void response.writeHead(200, { 'content-type': 'image/png' }).end(POSTER);
    const refused = refusal(request);
    if (refused) return refuse(refused, response);
    const answer = answers[request.path]?.(request);
    send(response, answer ? 200 : 400, answer);
  }

  const server = createServer((message, response) => void handle(message, response));
  await new Promise<void>((done) => server.listen(options.port ?? 0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    catalogueUrl: address,
    scoresUrl: address,
    requests,
    titles,
    elsewhere,
    change(type, title, time = new Date()) {
      const at = titles.findIndex((t) => t.id === title.id);
      titles.splice(at < 0 ? titles.length : at, at < 0 ? 0 : 1, title);
      changes.push({ type, id: title.id, time: Math.floor(time.getTime() / 1000) });
    },
    fail: (rule) => void rules.unshift({ ...rule, seen: 0 }),
    hold(path, matches = () => true) {
      let release = () => {};
      holds.push({ path, matches, until: new Promise((done) => (release = done)) });
      return () => release();
    },
    forgetPositions: () => void edition++,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
