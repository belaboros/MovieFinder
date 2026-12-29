import { requestJson, ServiceError } from './request.ts';

const answer = (status: number, headers: Record<string, string> = {}) =>
  new Response(status === 200 ? '{"fine":true}' : 'no', { status, headers });

function call(answers: (Response | Error)[], address = 'https://example.com/titles?apikey=SECRET') {
  const wait = vi.fn(async () => {});
  const fetch = vi.fn(async () => {
    const next = answers.shift();
    if (!next || next instanceof Error) throw next ?? new Error('too many requests');
    return next;
  });
  const init = { headers: { 'X-API-Key': 'SECRET' } };
  const result = requestJson({ service: 'catalogue', url: new URL(address), init, fetch, wait });
  return { result, fetch, wait };
}
const reasonOf = (promise: Promise<unknown>) => promise.catch((error: ServiceError) => error.reason);
const offline = () => new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
const cutOff = () => new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });

test('tries again with growing pauses while the service is busy', async () => {
  const { result, wait } = call([answer(503), cutOff(), answer(200)]);
  expect(await result).toEqual({ fine: true });
  expect(wait.mock.calls).toEqual([[1000], [3000]]);
});

test('gives up after three retries', async () => {
  const { result, fetch } = call([answer(503), answer(503), answer(503), answer(503), answer(200)]);
  expect(await reasonOf(result)).toBe('busy');
  expect(fetch).toHaveBeenCalledTimes(4);
});

test.each([
  [answer(401), 'key'],
  [answer(403), 'key'],
  [answer(400), 'data'],
  [answer(404), 'data'],
  [offline(), 'offline'],
])('does not try again after %j', async (first, reason) => {
  const { result, wait } = call([first]);
  expect(await reasonOf(result)).toBe(reason);
  expect(wait).not.toHaveBeenCalled();
});

test.each([
  [answer(429), answer(429), 'limit'],
  [answer(429, { 'Retry-After': '3600' }), answer(429), 'limit'],
  [new Response('<html>'), new Response('<html>'), 'data'],
])('tries once more before it believes %j', async (first, second, reason) => {
  const { result, fetch } = call([first, second, answer(200)]);
  expect(await reasonOf(result)).toBe(reason);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('tries again when the connection breaks in the middle of an answer', async () => {
  const broken = new Response(new ReadableStream({ start: (c) => c.error(cutOff()) }));
  expect(await call([broken, answer(200)]).result).toEqual({ fine: true });
});

test.each([408, 425])('a %i is a busy service, also with a position', async (status) => {
  const { result } = call([answer(status), answer(200)], 'https://example.com/titles?cursor=x');
  expect(await result).toEqual({ fine: true });
});

test('tells the log what happened', async () => {
  expect(await call([answer(404)]).result.catch((e: ServiceError) => e.detail)).toBe('/titles answered 404');
});

test('recognises a refused position', async () => {
  const { result } = call([answer(400)], 'https://example.com/titles?cursor=old');
  expect(await reasonOf(result)).toBe('cursor');
});

test('waits as long as the service asks, up to ten seconds', async () => {
  const { result, wait } = call([answer(429, { 'Retry-After': '10' }), answer(200)]);
  expect(await result).toEqual({ fine: true });
  expect(wait.mock.calls).toEqual([[10_000]]);
});

test.each([[answer(401)], [answer(400)], [offline()], [answer(404)]])('never shows the key: %j', async (first) => {
  const error = await call([first]).result.catch((e: Error) => e);
  expect(`${error}${JSON.stringify(error)}${(error as Error).stack}`).not.toContain('SECRET');
});
