import { get } from 'node:http';
import type { ServiceError, ServiceName } from '../domain/request.ts';
import { ACCOUNT, CLIENT, startGoogle, type Google } from '../../tests/stand-in/google.ts';
import { createSignIn } from './sign-in.ts';

let google: Google;
let pages: string[];
let keychain: Partial<Record<ServiceName, string>>;
let time: number;

function setUp({ openInBrowser = async (address: string) => void pages.push(await google.browse(address)), patience = 1000 } = {}) {
  const secrets = {
    read: async (service: ServiceName) => keychain[service] ?? null,
    save: async (service: ServiceName, key: string) => void (keychain[service] = key),
    remove: async (service: ServiceName) => void delete keychain[service],
  };
  return createSignIn({ secrets, openInBrowser, fetch, wait: async () => {}, now: () => new Date(time), addresses: google.addresses, patience });
}
const textOf = (promise: Promise<unknown>) => promise.then(() => 'no error', (error: ServiceError) => error.message);
const count = (line: string) => google.requests.filter((request) => request === line).length;

beforeEach(async () => {
  google = await startGoogle();
  pages = [];
  keychain = {};
  time = Date.now();
});
afterEach(() => google.close());

test('STORE-6: signs in through the browser, and remembers it', async () => {
  let address = '';
  const signIn = setUp({ openInBrowser: async (page) => {
    pages.push(await google.browse(page));
    address = new URL(page).searchParams.get('redirect_uri') ?? '';
  } });
  expect(await signIn.connect(CLIENT)).toEqual({ account: ACCOUNT });
  expect(pages[0]).toContain('You can go back to MovieFinder');
  expect(Object.keys(keychain)).toEqual(['drive']);
  expect(keychain.drive).toMatch(/^[\w-]+$/);
  await expect(fetch(address)).rejects.toThrow();

  const later = setUp();
  expect(await later.account()).toBe(ACCOUNT);
  expect(await later.accessToken()).toMatch(/^access-/);
});

test('ignores a page that does not belong to this sign-in', async () => {
  const answers: number[] = [];
  const signIn = setUp({ openInBrowser: async (page) => {
    const own = new URL(page).searchParams.get('redirect_uri')!;
    for (const end of ['/?code=x&state=wrong', '/other?code=x', '/']) answers.push((await fetch(own + end)).status);
    answers.push(await new Promise((done) => get({ port: new URL(own).port, host: '127.0.0.1', path: '//' }, (r) => done(r.resume().statusCode ?? 0))));
    await google.browse(page);
  } });
  expect(await signIn.connect(CLIENT)).toEqual({ account: ACCOUNT });
  expect(answers).toEqual([400, 400, 400, 400]);
});

test.each([
  ['deny', 'Google was not allowed to give access'],
  ['no-access', 'Tick that box'],
  ['leave', 'Nobody signed in within 5 minutes'],
] as const)('when the user does this: %s, an earlier connection still works', async (answer, text) => {
  const signIn = setUp({ patience: 100 });
  await signIn.connect(CLIENT);
  const before = keychain.drive;
  google.user.answer = answer;
  expect(await textOf(signIn.reconnect())).toContain(text);
  expect(keychain.drive).toBe(before);
  expect(await signIn.accessToken()).toMatch(/^access-/);
});

test('can be cancelled', async () => {
  google.user.answer = 'leave';
  const signIn = setUp({ patience: 60_000 });
  const result = textOf(signIn.connect(CLIENT));
  await vi.waitFor(() => expect(count('GET /sign-in')).toBe(1));
  signIn.cancel();
  expect(await result).toBe('The sign-in was cancelled');
});

test('says when the browser does not open', async () => {
  const signIn = setUp({ openInBrowser: async () => Promise.reject(new Error('no')) });
  expect(await textOf(signIn.connect(CLIENT))).toBe('The browser could not be opened');
});

test('names a wrong client ID or secret, and saves nothing', async () => {
  const signIn = setUp();
  const text = await textOf(signIn.connect({ ...CLIENT, secret: 'SECRET-wrong' }));
  expect(text).toContain('does not know this client ID and secret');
  expect(text).not.toContain('SECRET');
  expect(keychain).toEqual({});
});

test('renews the access once, also for several requests at the same time', async () => {
  const signIn = setUp();
  await signIn.connect(CLIENT);
  const first = await signIn.accessToken();
  time += 3600_000;
  const [one, two] = await Promise.all([signIn.accessToken(), signIn.accessToken()]);
  expect(one).toBe(two);
  expect(one).not.toBe(first);
  expect(count('POST /token')).toBe(2);
});

test('asks to sign in again when Google has ended the access', async () => {
  const signIn = setUp();
  await signIn.connect(CLIENT);
  google.endSignIns();
  expect(await textOf(signIn.accessToken({ renew: true }))).toBe('Google Drive needs you to sign in again');
  expect(await signIn.reconnect()).toEqual({ account: ACCOUNT });
});

test('disconnecting also tells Google, and works without a network', async () => {
  const signIn = setUp();
  await signIn.connect(CLIENT);
  const saved = keychain.drive!;
  await signIn.disconnect();
  expect(keychain).toEqual({});
  expect(count('POST /revoke')).toBe(1);
  expect(await textOf(signIn.accessToken())).toBe('Google Drive is not connected');
  keychain.drive = saved;
  google.fail({ request: 'POST /revoke', times: 9 });
  await setUp().disconnect();
  expect(keychain).toEqual({});
});

test('an item in the Keychain that somebody else made does not count as a sign-in', async () => {
  for (const item of [{}, null, 5, { account: 'somebody' }]) {
    keychain.drive = Buffer.from(JSON.stringify(item)).toString('base64url');
    expect(await setUp().account()).toBeNull();
    await expect(setUp().accessToken()).rejects.toMatchObject({ reason: 'key' });
  }
  expect(google.requests).toEqual([]);
});
