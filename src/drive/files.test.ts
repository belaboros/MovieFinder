import { randomBytes } from 'node:crypto';
import type { ServiceError } from '../domain/request.ts';
import { CLIENT, startGoogle, type Google } from '../../tests/stand-in/google.ts';
import type { DriveFiles } from '../domain/cloud.ts';
import { createDriveFiles } from './files.ts';
import { createMarker } from './marker.ts';
import { createSignIn } from './sign-in.ts';

let google: Google;
beforeEach(async () => {
  google = await startGoogle();
});
afterEach(() => google.close());

/** Each call is another Mac with the same Google account. */
async function connectMac(): Promise<DriveFiles> {
  let saved: string | null = null;
  const secrets = { read: async () => saved, save: async (_: string, key: string) => void (saved = key), remove: async () => {} };
  const shared = { fetch, wait: async () => {}, now: () => new Date(), addresses: google.addresses };
  const signIn = createSignIn({ ...shared, secrets, openInBrowser: async (page) => void (await google.browse(page)) });
  await signIn.connect(CLIENT);
  return createDriveFiles({ ...shared, signIn });
}
const reasonOf = (promise: Promise<unknown>) => promise.then(() => 'none', (error: ServiceError) => error.reason);
const text = async (files: DriveFiles) => (await files.read('my-data.json'))?.content.toString();
const names = () => google.files.map(({ name }) => name);

test('P-9: keeps the files in a visible folder, and replaces their content', async () => {
  const files = await connectMac();
  expect(await files.read('my-data.json')).toBeNull();
  const first = await files.write('my-data.json', Buffer.from('one'));
  const second = await files.write('my-data.json', Buffer.from('two'));
  expect(names()).toEqual(['MovieFinder', 'my-data.json']);
  expect(google.files[1]!.parents).toEqual([google.files[0]!.id]);
  expect(second.version).not.toBe(first.version);
  expect(await files.versions()).toEqual({ 'my-data.json': second.version });
  expect(await text(await connectMac())).toBe('two');
});

test('asks for all versions with one request', async () => {
  const files = await connectMac();
  google.requests.length = 0;
  await files.versions();
  expect(google.requests).toEqual(['GET /drive/v3/files']);
});

test('finds a renamed and moved folder, and makes a new one when it is in the bin', async () => {
  const files = await connectMac();
  await files.write('my-data.json', Buffer.from('one'));
  Object.assign(google.files[0]!, { name: 'Films', parents: ['elsewhere'] });
  await files.write('catalogue.json.gz', Buffer.from('list'));
  expect(names()).toEqual(['Films', 'my-data.json', 'catalogue.json.gz']);
  for (const file of google.files) file.trashed = true;
  await files.write('my-data.json', Buffer.from('two'));
  expect(names().slice(3)).toEqual(['MovieFinder', 'my-data.json']);
});

test('finds its way back after a file was deleted for good', async () => {
  const files = await connectMac();
  await files.note('in-use.json', { computer: 'one' });
  await files.notes('in-use.json');
  google.files.length = 0;
  await expect(files.notes('in-use.json')).rejects.toThrow();
  expect((await files.notes('in-use.json')).notes.computer).toBeUndefined();
});

test('two Macs that start at the same time end up with the same file', async () => {
  const [one, two] = [await connectMac(), await connectMac()];
  await Promise.all([one.write('my-data.json', Buffer.from('one')), two.write('my-data.json', Buffer.from('two'))]);
  expect(await text(one)).toBe(await text(two));
  await two.write('my-data.json', Buffer.from('three'));
  expect(await text(one)).toBe('three');
});

test('sends a large file, and a break leaves the old one', async () => {
  const files = await connectMac();
  await files.write('catalogue.json.gz', Buffer.from('old'));
  const large = randomBytes(6 * 1024 * 1024);
  google.fail({ request: 'PUT /upload', cutOff: true, times: 4 });
  expect(await reasonOf(files.write('catalogue.json.gz', large))).toBe('busy');
  expect((await files.read('catalogue.json.gz'))?.content.toString()).toBe('old');
  await files.write('catalogue.json.gz', large);
  expect((await files.read('catalogue.json.gz'))?.content.equals(large)).toBe(true);
});

test.each([
  [403, 'storageQuotaExceeded', 1, 'full'],
  [403, 'insufficientFilePermissions', 1, 'key'],
  [403, 'accessNotConfigured', 1, 'key'],
  [403, 'userRateLimitExceeded', 3, 'none'],
  [503, 'backendError', 3, 'none'],
  [503, 'backendError', 4, 'busy'],
])('answers %i %s, %i times: %s', async (status, reason, times, expected) => {
  const files = await connectMac();
  await files.write('my-data.json', Buffer.from('one'));
  google.fail({ request: 'PATCH /upload', status, reason, times });
  expect(await reasonOf(files.write('my-data.json', Buffer.from('two')))).toBe(expected);
});

test('says that there is no network', async () => {
  const files = await connectMac();
  await google.close();
  expect(await reasonOf(files.versions())).toBe('offline');
});

test('goes on when Google has ended the access early', async () => {
  const files = await connectMac();
  google.endAccess();
  await files.write('my-data.json', Buffer.from('one'));
  google.endSignIns();
  expect(await reasonOf(files.versions())).toBe('key');
});

describe('P-11: the in-use marker', () => {
  const start = async (computer: string, renewEvery = 60_000) => {
    const onLost = vi.fn();
    const files = await connectMac();
    const marker = createMarker({ files, me: { computer, name: `Mac ${computer}` }, onLost, log: () => {}, renewEvery });
    onTestFinished(() => marker.stop());
    return { marker, onLost, files };
  };

  test('tells which other computer uses MovieFinder, until that has ended', async () => {
    const [one, two] = [await start('one'), await start('two')];
    expect(await one.marker.claim()).toBeNull();
    expect(await two.marker.claim()).toMatchObject({ name: 'Mac one' });
    await one.marker.release();
    expect(await two.marker.claim()).toBeNull();
    expect(google.file('in-use.json')!.revision).toBe(1);
  });

  test('is free 5 minutes after a crash, by the clock of Google', async () => {
    const [one, two] = [await start('one'), await start('two')];
    google.clock.ahead = 24 * 60 * 60 * 1000;
    await one.marker.claim();
    google.clock.ahead += 4 * 60 * 1000;
    expect(await two.marker.claim()).not.toBeNull();
    google.clock.ahead += 2 * 60 * 1000;
    expect(await two.marker.claim()).toBeNull();
  });

  test('is renewed while the app runs, and taken over', async () => {
    const [one, two] = [await start('one', 20), await start('two')];
    await one.marker.claim();
    const { renewed } = google.file('in-use.json')!.appProperties;
    google.clock.ahead = 60_000;
    await vi.waitFor(() => expect(google.file('in-use.json')!.appProperties.renewed).not.toBe(renewed));
    await two.marker.takeOver();
    await vi.waitFor(() => expect(one.onLost).toHaveBeenCalledWith(expect.objectContaining({ name: 'Mac two' })));
    await one.marker.release();
    expect(google.file('in-use.json')!.appProperties.computer).toBe('two');
  });

  test('a takeover stays when the other computer is just renewing', async () => {
    const [one, two] = [await start('one', 20), await start('two')];
    await one.marker.claim();
    const { note } = one.files;
    one.files.note = async (...change) => {
      one.files.note = note;
      await two.marker.takeOver();
      return note(...change);
    };
    await vi.waitFor(() => expect(one.onLost).toHaveBeenCalledWith(expect.objectContaining({ name: 'Mac two' })));
    expect(google.file('in-use.json')!.appProperties.computer).toBe('two');
  });
});
