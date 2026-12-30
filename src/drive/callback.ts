import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

const PAGE = (text: string) =>
  `<!doctype html><meta charset="utf-8"><title>MovieFinder</title><body style="font:18px sans-serif;margin:15vh auto;max-width:30em"><h1>MovieFinder</h1><p>${text}</p>`;

function show(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
    connection: 'close',
  });
  response.end(PAGE(text));
}

/** Any program on this Mac can send something that is not an address at all. */
const addressOf = ({ url = '/' }: IncomingMessage) => URL.parse(url, 'http://127.0.0.1') ?? new URL('http://127.0.0.1/unreadable');

export interface Callback {
  /** The temporary address on this Mac to which Google sends the browser. */
  address: string;
  /** The sign-in code, or an error from Google. Everything that does not belong to this sign-in is ignored. */
  answer: Promise<{ code: string } | { error: string }>;
  close(): void;
}

export async function waitForBrowser(state: string): Promise<Callback> {
  let finish: (answer: { code: string } | { error: string }) => void;
  const answer = new Promise<{ code: string } | { error: string }>((done) => (finish = done));
  let isDone = false;
  const server = createServer((request, response) => {
    const { pathname, searchParams } = addressOf(request);
    const [code, error] = [searchParams.get('code'), searchParams.get('error')];
    if (isDone || pathname !== '/' || searchParams.get('state') !== state || !(code || error)) {
      return show(response, 400, 'This page belongs to no sign-in. Start again in MovieFinder.');
    }
    isDone = true;
    show(response, 200, error ? 'The sign-in was not finished. You can go back to MovieFinder.' : 'You can go back to MovieFinder.');
    finish(error ? { error } : { code: code ?? '' });
  });
  await new Promise<void>((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    answer,
    close: () => void server.close(),
  };
}
