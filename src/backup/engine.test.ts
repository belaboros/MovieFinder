import { join } from 'node:path';
import { readdirSync } from 'node:fs';
import { CLIENT, startGoogle, type Google } from '../../tests/stand-in/google.ts';
import { temporaryFolder } from '../../tests/support/temp-folder.ts';
import type { Backup, CatalogueCopy } from '../domain/cloud.ts';
import { changeEntry, type Mark } from '../domain/entry.ts';
import { FIRST_PREFERENCES } from '../domain/preferences.ts';
import type { ServiceName } from '../domain/request.ts';
import type { Store } from '../domain/services.ts';
import type { Title } from '../domain/title.ts';
import { createDriveFiles } from '../drive/files.ts';
import { createMarker } from '../drive/marker.ts';
import { createSignIn } from '../drive/sign-in.ts';
import { openStore } from '../store/database.ts';
import { createBackup } from './engine.ts';

const MINUTE = 60_000;
const HORROR = { ...FIRST_PREFERENCES, genres: ['Horror'] };
let google: Google;
let ahead: number;
const now = () => new Date(Date.UTC(2027, 0, 10) + ahead);
const pass = (minutes = 1) => void (ahead += minutes * MINUTE);

beforeEach(async () => {
  google = await startGoogle();
  ahead = 0;
});
afterEach(() => google.close());

interface Mac {
  backup: Backup;
  store: Store;
  folder: string;
  adopted: CatalogueCopy[];
  busy: { is: boolean };
  network: { down: boolean };
  keychain: { locked: boolean };
  log: string[];
  mark(id: string, mark?: Mark, on?: boolean): void;
  rename(to: string): void;
  /** As after the end of the app. */
  restart(): Backup;
  marks(): Record<string, string>;
}

/** Another computer with its own folder and Keychain. Tests about the marker let it be renewed often. */
function newMac(name: string, renewEvery = MINUTE): Mac {
  const folder = temporaryFolder();
  const store = openStore(join(folder, 'moviefinder.db'), now);
  const keys: Partial<Record<ServiceName, string>> = {};
  const keychain = { locked: false };
  const secrets = {
    async read(service: ServiceName) {
      if (keychain.locked) throw new Error('macOS did not allow it');
      return keys[service] ?? null;
    },
    save: async (service: ServiceName, key: string) => void (keys[service] = key),
    remove: async (service: ServiceName) => void delete keys[service],
  };
  const adopted: CatalogueCopy[] = [];
  const busy = { is: false };
  const log: string[] = [];
  const network = { down: false };
  const unsteady = async (url: URL, init: RequestInit) => {
    if (network.down) throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
    return fetch(url, init);
  };
  const shared = { fetch: unsteady, wait: async () => {}, now, addresses: google.addresses };
  const signIn = createSignIn({ ...shared, secrets, openInBrowser: async (page) => void (await google.browse(page)) });
  const files = createDriveFiles({ ...shared, signIn });
  const sync = {
    adopt(copy: CatalogueCopy) {
      if (busy.is) return false;
      adopted.push(copy);
      store.importCatalogue(copy);
      return true;
    },
  };
  const mac = { id: `id of ${name}`, name };
  const create = () => createBackup({
    signIn, files, store, sync, now, onStatus: () => {}, log: (line) => log.push(line), mac, retryEvery: 20,
    createMarker: (options) => createMarker({ ...options, files, log: () => {}, renewEvery }),
  });
  const started: Backup[] = [];
  function restart(): Backup {
    const fresh = create();
    started.push(fresh);
    return fresh;
  }
  const backup = restart();
  onTestFinished(async () => {
    await Promise.all(started.map((one) => one.leave()));
    store.close();
  });
  return {
    backup, store, folder, rename: (to) => void (mac.name = to), adopted, busy, network, keychain, log, restart,
    mark: (id, mark = 'watchlist', on = true) => store.saveEntry(id, changeEntry(store.entry(id), { mark, on })),
    marks: () => Object.fromEntries(store.myData().entries.map(({ id, watched, onWatchlist, onBlacklist }) => [id, (watched ? 'w' : '') + (onWatchlist ? 'l' : '') + (onBlacklist ? 'b' : '')])),
  };
}

const title = (id: string): Title => ({ id, kind: 'movie', imdbId: null, tmdbId: Number(id), name: `Title ${id}`, year: 2020, overview: '', genres: [], poster: null, offer: 'store' });
/** As after a download for a country. */
function fill({ store }: Mac, { country = 'nl', count = 5 } = {}): void {
  store.savePage(Array.from({ length: count }, (_, i) => title(String(i + 1))), { country });
  store.publish('replace', { markNew: false, state: { listCountry: country, lastRefresh: now().toISOString() } });
}
/** A Mac in use, with the first upload done. */
async function usedMac(name = 'One', renewEvery?: number): Promise<Mac> {
  const mac = newMac(name, renewEvery);
  fill(mac);
  await mac.backup.connect(CLIENT);
  return mac;
}
/** Both have the same titles. Only one uses MovieFinder at a time. */
async function twoMacs(): Promise<[Mac, Mac]> {
  const one = await usedMac('One');
  await one.backup.leave();
  const two = newMac('Two');
  await two.backup.connect(CLIENT);
  await two.backup.leave();
  return [one, two];
}
const content = (name: string) => google.file(name)!.content;
const inDrive = () => JSON.parse(content('my-data.json').toString()) as { entries: { id: string }[] };
const count = (line: string) => google.requests.filter((request) => request.startsWith(line)).length;
const EVERYTHING = { titles: 99, preferences: true, unreadable: false };
const NOTHING = { titles: 0, preferences: false, unreadable: false };

describe('synchronizing', () => {
  test('UJ-2: uploads what is newer on the Mac, once', async () => {
    const mac = await usedMac();
    mac.mark('1');
    expect(mac.backup.status()).toMatchObject({ connection: 'connected', waiting: { myData: true, movieData: false }, error: null });
    await mac.backup.synchronize();
    expect(mac.backup.status().waiting).toEqual({ myData: false, movieData: false });
    expect(inDrive().entries).toMatchObject([{ id: '1', onWatchlist: true }]);
    expect(count('PATCH /upload')).toBe(3); // The list once, and my data twice.
  });

  test('asks one question when nothing has changed', async () => {
    const mac = await usedMac();
    google.requests.length = 0;
    await mac.backup.synchronize();
    expect(google.requests.filter((line) => !line.includes('/files/'))).toEqual(['GET /drive/v3/files']);
    expect(count('PATCH /upload')).toBe(0);
  });

  test('UJ-2: an exit with one change needs only four requests', async () => {
    const mac = await usedMac();
    mac.mark('1');
    google.requests.length = 0;
    await mac.backup.finish();
    await mac.backup.leave();
    const kinds = google.requests.map((line) => line.replace(/files\/.*/, 'files/…'));
    expect(kinds).toEqual(['GET /drive/v3/files', 'PATCH /upload/drive/v3/files/…', 'GET /drive/v3/files/…', 'PATCH /drive/v3/files/…']);
  });

  test('UJ-1: reads what is newer in Drive, and sends nothing back', async () => {
    const [one, two] = await twoMacs();
    one.mark('1');
    one.store.savePreferences(HORROR);
    await one.backup.synchronize();
    const uploads = count('PATCH /upload');
    const { dataVersion } = two.backup.status();
    await two.backup.synchronize();
    expect(two.marks()).toEqual({ '1': 'l' });
    expect(two.store.preferences()).toEqual(HORROR);
    expect(two.backup.status().dataVersion).toBeGreaterThan(dataVersion);
    expect(count('PATCH /upload')).toBe(uploads);
  });

  test('P-12: keeps the changes of both Macs', async () => {
    const [one, two] = await twoMacs();
    one.mark('1');
    one.mark('2');
    pass();
    two.mark('2', 'blacklist');
    two.mark('3', 'watched');
    await one.backup.synchronize();
    await two.backup.synchronize();
    await one.backup.synchronize();
    expect(one.marks()).toEqual({ '1': 'l', '2': 'b', '3': 'w' });
    expect(two.marks()).toEqual(one.marks());
  });

  test('a Mac that comes back after weeks brings no removed mark back', async () => {
    const [one, two] = await twoMacs();
    two.mark('1');
    await two.backup.synchronize();
    await one.backup.synchronize();
    pass();
    one.mark('1', 'watchlist', false);
    await one.backup.synchronize();
    pass(60 * 24 * 21);
    two.mark('2');
    await two.backup.synchronize();
    expect(two.marks()).toEqual({ '1': '', '2': 'l' });
  });

  test('a change during the upload still waits', async () => {
    const mac = await usedMac();
    mac.mark('1');
    const release = google.hold('PATCH /upload');
    const upload = mac.backup.synchronize();
    await vi.waitFor(() => expect(count('PATCH /upload')).toBe(3));
    mac.mark('2');
    release();
    await upload;
    expect(mac.backup.status().waiting.myData).toBe(true);
  });

  test('a break after the movie data leaves my data in Drive as it was', async () => {
    const mac = await usedMac();
    const before = content('my-data.json');
    pass();
    fill(mac, { count: 6 });
    mac.mark('1');
    google.fail({ request: 'PATCH /upload', times: 4, after: 1 });
    await mac.backup.synchronize();
    expect(mac.backup.status()).toMatchObject({ waiting: { myData: true, movieData: false }, error: 'Google Drive is not answering. Try again later' });
    expect(content('my-data.json')).toBe(before);
    await mac.backup.synchronize();
    expect(mac.backup.status()).toMatchObject({ waiting: { myData: false, movieData: false }, error: null });
  });

  test('says when Drive is full, and when the sign-in has ended', async () => {
    const mac = await usedMac();
    mac.mark('1');
    google.fail({ request: 'PATCH /upload', status: 403, reason: 'storageQuotaExceeded' });
    await mac.backup.synchronize();
    expect(mac.backup.status()).toMatchObject({ connection: 'connected', error: 'Google Drive has no space left' });
    google.endSignIns();
    await mac.backup.synchronize();
    expect(mac.backup.status()).toMatchObject({ connection: 'expired', waiting: { myData: true } });
    await mac.backup.connect(null);
    expect(mac.backup.status()).toMatchObject({ connection: 'connected', error: null, waiting: { myData: false } });
  });

  test.each([
    ['damaged', '{"version":1,"entries":[{"id":7}]}', 'is damaged'],
    ['not finished', '{"version":1,"ent', 'is damaged'],
    ['made by a newer version', '{"version":2}', 'newer version of MovieFinder'],
  ])('does not touch a file that is %s', async (_, text, problem) => {
    const mac = await usedMac();
    mac.mark('1');
    Object.assign(google.file('my-data.json')!, { content: Buffer.from(text), revision: 99 });
    await mac.backup.synchronize();
    expect(mac.backup.status().error).toContain(problem);
    expect(content('my-data.json').toString()).toBe(text);
    expect(mac.marks()).toEqual({ '1': 'l' });
  });

  test('uploads again when the files were deleted in Drive', async () => {
    const mac = await usedMac();
    for (const file of google.files) file.trashed = true;
    await mac.backup.synchronize();
    expect(google.file('my-data.json')).toBeDefined();
    expect(google.file('catalogue.json.gz')).toBeDefined();
  });

  test('P-13: goes on by itself when the network is back', async () => {
    const mac = await usedMac();
    mac.network.down = true;
    mac.mark('1');
    await mac.backup.synchronize();
    expect(mac.backup.status()).toMatchObject({ connection: 'offline', waiting: { myData: true } });
    mac.network.down = false;
    await vi.waitFor(() => expect(mac.backup.status()).toMatchObject({ connection: 'connected', waiting: { myData: false }, error: null }));
  });
});

describe('P-17: a new Mac', () => {
  test('gets my data and the titles, and its defaults do not win', async () => {
    const one = await usedMac();
    one.store.savePreferences(HORROR);
    one.mark('1', 'watched');
    await one.backup.synchronize();
    await one.backup.leave();
    const uploads = count('PATCH /upload');

    const two = newMac('Two');
    await two.backup.connect(CLIENT);
    expect(two.marks()).toEqual({ '1': 'w' });
    expect(two.store.preferences()).toEqual(HORROR);
    expect(two.store.list()).toHaveLength(5);
    expect(two.store.state()).toMatchObject({ country: 'nl', listCountry: 'nl', countryElsewhere: null });
    expect(two.backup.status().waiting).toEqual({ myData: false, movieData: false });
    expect(count('PATCH /upload')).toBe(uploads);
  });

  test('keeps the name of a title on my lists that Apple TV no longer has', async () => {
    const one = await usedMac();
    one.mark('5');
    pass();
    fill(one, { count: 4 });
    await one.backup.synchronize();
    await one.backup.leave();
    const two = newMac('Two');
    await two.backup.connect(CLIENT);
    expect(two.store.list().find(({ id }) => id === '5')).toMatchObject({ name: 'Title 5', offer: 'gone' });
  });

  test('works without anything in Drive', async () => {
    const mac = newMac('One');
    await mac.backup.connect(CLIENT);
    expect(mac.backup.status()).toMatchObject({ connection: 'connected', waiting: { myData: false, movieData: false }, error: null });
    expect(google.file('my-data.json')).toBeUndefined();
  });
});

describe('the movie data', () => {
  test('a newer list is taken over, an older one is replaced', async () => {
    const [one, two] = await twoMacs();
    pass();
    fill(two, { count: 7 });
    await two.backup.synchronize();
    await one.backup.synchronize();
    expect(one.store.list()).toHaveLength(7);
    expect(one.adopted).toHaveLength(1);
    expect(one.backup.status().waiting.movieData).toBe(false);
  });

  test('is taken over later when a download runs', async () => {
    const [one, two] = await twoMacs();
    pass();
    fill(two, { count: 7 });
    await two.backup.synchronize();
    one.busy.is = true;
    await one.backup.synchronize();
    expect(one.store.list()).toHaveLength(5);
    one.busy.is = false;
    await one.backup.synchronize();
    expect(one.store.list()).toHaveLength(7);
  });

  test('a damaged list in Drive is replaced', async () => {
    const mac = await usedMac();
    Object.assign(google.file('catalogue.json.gz')!, { content: Buffer.from('damaged'), revision: 99 });
    await mac.backup.synchronize();
    expect(content('catalogue.json.gz').length).toBeGreaterThan(50);
    expect(mac.backup.status().error).toBeNull();
  });

  test('another country is taken over with its list', async () => {
    const [one, two] = await twoMacs();
    pass();
    fill(two, { country: 'de', count: 3 });
    await two.backup.synchronize();
    await one.backup.synchronize();
    expect(one.store.state()).toMatchObject({ country: 'de', listCountry: 'de', countryElsewhere: null });
    expect(one.store.list()).toHaveLength(3);
  });

  test('another country without its list waits for the user', async () => {
    const [one, two] = await twoMacs();
    pass();
    two.store.saveState({ country: 'de' });
    await two.backup.synchronize();
    await one.backup.synchronize();
    expect(one.backup.status()).toMatchObject({ countryElsewhere: 'de', waiting: { myData: false, movieData: false } });
    expect(one.store.list()).toHaveLength(5);
    pass();
    one.backup.keepCountry();
    expect(one.backup.status()).toMatchObject({ countryElsewhere: null, waiting: { myData: true } });
    await one.backup.synchronize();
    expect(JSON.parse(content('my-data.json').toString()).country).toBe('nl');
  });
});

describe('UJ-3: replacing one side', () => {
  /** Drive has a newer mark for title 1, and Mac one has a newer mark for title 2. */
  async function bothChanged(): Promise<[Mac, Mac]> {
    const [one, two] = await twoMacs();
    pass();
    two.mark('1');
    await two.backup.synchronize();
    pass();
    one.mark('2');
    return [one, two];
  }

  test('the copy in Drive, after a warning', async () => {
    const [one, two] = await bothChanged();
    expect(await one.backup.compare()).toEqual({ drive: { ...NOTHING, titles: 1 }, mac: { ...NOTHING, titles: 1 } });
    expect(await one.backup.replace('drive', NOTHING)).toEqual({ ...NOTHING, titles: 1 });
    expect(inDrive().entries.map(({ id }) => id)).toEqual(['1']);
    expect(await one.backup.replace('drive', { ...NOTHING, titles: 1 })).toBeNull();
    expect(one.marks()).toEqual({ '1': '', '2': 'l' });
    expect(one.backup.status().waiting.myData).toBe(false);
    await two.backup.synchronize();
    expect(two.marks()).toEqual({ '1': '', '2': 'l' });
  });

  test('the data on this Mac, which is set aside first', async () => {
    const [one, two] = await bothChanged();
    expect(await one.backup.replace('mac', EVERYTHING)).toBeNull();
    expect(one.marks()).toEqual({ '1': 'l', '2': '' });
    expect(readdirSync(one.folder).filter((name) => name.startsWith('my-data-before-'))).toHaveLength(1);
    await two.backup.synchronize();
    await one.backup.synchronize();
    expect(one.marks()).toEqual({ '1': 'l', '2': '' });
  });

  test('without a warning when nothing newer is lost', async () => {
    const mac = await usedMac();
    mac.mark('1');
    expect(await mac.backup.replace('drive', NOTHING)).toBeNull();
    expect(inDrive().entries).toHaveLength(1);
  });

  test('a damaged copy can be replaced, but not used', async () => {
    const mac = await usedMac();
    mac.mark('1');
    Object.assign(google.file('my-data.json')!, { content: Buffer.from('{'), revision: 99 });
    expect((await mac.backup.compare()).drive.unreadable).toBe(true);
    await expect(mac.backup.replace('mac', EVERYTHING)).rejects.toThrow('damaged');
    expect(await mac.backup.replace('drive', EVERYTHING)).toMatchObject({ unreadable: true });
    expect(await mac.backup.replace('drive', { ...EVERYTHING, unreadable: true })).toBeNull();
    expect(inDrive().entries).toHaveLength(1);
  });
});

describe('UJ-3: a replacement that fails', () => {
  const full = () => google.fail({ request: 'PATCH /upload', status: 403, reason: 'storageQuotaExceeded' });

  test('leaves both sides as they were when Drive should be replaced', async () => {
    const [one, two] = await twoMacs();
    two.mark('1');
    await two.backup.synchronize();
    full();
    await expect(one.backup.replace('drive', EVERYTHING)).rejects.toThrow('no space left');
    expect(one.marks()).toEqual({});
    await one.backup.synchronize();
    expect(one.marks()).toEqual({ '1': 'l' });
  });

  test('is done for this Mac, and the upload waits', async () => {
    const [one, two] = await twoMacs();
    two.mark('1');
    await two.backup.synchronize();
    pass();
    one.mark('2');
    full();
    expect(await one.backup.replace('mac', EVERYTHING)).toBeNull();
    expect(one.marks()).toEqual({ '1': 'l', '2': '' });
    expect(one.backup.status()).toMatchObject({ waiting: { myData: true }, error: 'Google Drive has no space left' });
  });

  test('keeps a change that is made while Drive is replaced', async () => {
    const mac = await usedMac();
    const release = google.hold('PATCH /upload');
    const before = count('PATCH /upload');
    const replacing = mac.backup.replace('drive', EVERYTHING);
    await vi.waitFor(() => expect(count('PATCH /upload')).toBe(before + 1));
    mac.mark('3');
    release();
    await replacing;
    expect(mac.marks()).toEqual({ '3': 'l' });
    expect(mac.backup.status().waiting.myData).toBe(true);
  });
});

describe('what goes wrong around the use', () => {
  test('my data still arrives at the exit when another computer has taken over', async () => {
    const one = await usedMac('One');
    await one.backup.leave();
    const two = newMac('Two');
    await two.backup.connect(CLIENT);
    const offline = one.restart(); // It has not asked who uses MovieFinder.
    one.network.down = true;
    await offline.start();
    one.mark('1');
    one.network.down = false;
    await offline.finish();
    expect(offline.status()).toMatchObject({ usedBy: 'Two', waiting: { myData: false } });
    expect(inDrive().entries.map(({ id }) => id)).toEqual(['1']);
  });

  test('P-13: "Use it here" also works without a connection', async () => {
    await usedMac('One');
    const two = newMac('Two');
    fill(two);
    await two.backup.connect(CLIENT);
    two.network.down = true;
    await two.backup.takeOver();
    expect(two.backup.status()).toMatchObject({ usedBy: null, connection: 'offline' });
  });

  test('a Keychain that cannot be read does not look like a Mac without Google Drive', async () => {
    const mac = await usedMac();
    mac.keychain.locked = true;
    const again = mac.restart();
    await again.start();
    expect(again.status()).toMatchObject({ connection: 'expired', error: 'Google Drive needs a sign-in that MovieFinder can read from the Keychain' });
  });

  test('tries again when Google limits the requests', async () => {
    const mac = await usedMac();
    mac.mark('1');
    google.fail({ request: 'GET /drive/v3/files', status: 429, times: 2 });
    await mac.backup.synchronize();
    expect(mac.backup.status().error).toBe('Google Drive is busy. Try again later');
    await vi.waitFor(() => expect(mac.backup.status()).toMatchObject({ error: null, waiting: { myData: false } }), 5000);
  });

  test('a copied data folder counts as another computer', async () => {
    const one = await usedMac('One');
    const two = newMac('Two');
    two.store.saveState({ cloud: one.store.state().cloud });
    await two.backup.connect(CLIENT);
    expect(two.backup.status().usedBy).toBe('One');
  });

  test('a Mac that got another name after a crash is still the same one', async () => {
    const mac = await usedMac('BB MacBook Pro');
    mac.rename('mac');
    const again = mac.restart();
    await again.start();
    expect(again.status()).toMatchObject({ connection: 'connected', usedBy: null });
  });

  test('a list from the future does not stop newer ones', async () => {
    const mac = await usedMac();
    mac.store.saveState({ lastRefresh: '2029-01-01T00:00:00.000Z' });
    await mac.backup.synchronize();
    expect(mac.backup.status().waiting.movieData).toBe(false);
    fill(mac, { count: 6 });
    expect(mac.backup.status().waiting.movieData).toBe(true);
  });
});

describe('RUN-1: two computers', () => {
  test('the second one waits, takes over, and nothing is lost', async () => {
    const one = await usedMac('One', 20);
    const two = newMac('Two');
    fill(two);
    await two.backup.connect(CLIENT);
    expect(two.backup.status().usedBy).toBe('One');
    one.mark('1');
    await two.backup.takeOver();
    expect(two.backup.status().usedBy).toBeNull();
    await vi.waitFor(() => expect(one.backup.status().usedBy).toBe('Two'), 5000);
    const uploads = count('PATCH /upload');
    await one.backup.synchronize();
    expect(count('PATCH /upload')).toBe(uploads);
    await one.backup.takeOver();
    expect(inDrive().entries.map(({ id }) => id)).toEqual(['1']);
  });

  test('disconnecting leaves the files in Drive', async () => {
    const mac = await usedMac();
    await mac.backup.disconnect();
    expect(mac.backup.status()).toMatchObject({ connection: 'none', account: null, lastSynchronized: null });
    expect(google.file('my-data.json')).toBeDefined();
    await mac.backup.start();
    expect(mac.backup.status().connection).toBe('none');
  });
});
