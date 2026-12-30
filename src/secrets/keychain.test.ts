import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createKeychain } from './keychain.ts';
import { temporaryFolder } from '../../tests/support/temp-folder.ts';

const tool = resolve(import.meta.dirname, '../../tests/stand-in/security.mjs');
const NAME = 'MovieFinder-MDBList';
let file: string;
const content = () => JSON.parse(readFileSync(file, 'utf8'));
const start = (data: object) => writeFileSync(file, JSON.stringify({ items: [], calls: [], ...data }));

beforeEach(() => {
  file = join(temporaryFolder(), 'keychain.json');
  vi.stubEnv('STAND_IN_KEYCHAIN', file);
  start({});
});

test('reads a key, and says when there is none', async () => {
  start({ items: [{ service: NAME, account: 'bela', key: 'abc-12345' }] });
  const keychain = createKeychain({ tool });
  expect(await keychain.read('scores')).toBe('abc-12345');
  expect(await keychain.read('catalogue')).toBeNull();
});

test('says when macOS does not allow it', async () => {
  start({ refuse: true });
  await expect(createKeychain({ tool }).read('scores')).rejects.toThrow('macOS did not allow MovieFinder to read the key');
});

test('changes an item that was made by hand, and keeps its account name', async () => {
  const account = 'Bela "home" \\ laptop';
  start({ items: [{ service: NAME, account, key: 'old-12345' }] });
  await createKeychain({ tool }).save('scores', 'new-12345');
  expect(content().items).toEqual([{ service: NAME, account, key: 'new-12345' }]);
});

test('makes a new item when there is none', async () => {
  await createKeychain({ tool }).save('catalogue', 'key-12345');
  expect(content().items).toMatchObject([{ service: 'MovieFinder-StreamingAvailability', key: 'key-12345' }]);
});

test('never puts a key on a command line', async () => {
  await createKeychain({ tool }).save('scores', 'SECRET-123');
  expect(content().calls.length).toBeGreaterThan(0);
  expect(JSON.stringify(content().calls)).not.toContain('SECRET');
});

test('refuses text that is not a key', async () => {
  await expect(createKeychain({ tool }).save('scores', 'a" -w "b c')).rejects.toThrow('This does not look like a key');
  expect(content().calls).toEqual([]);
});

test('notices when the key was not saved', async () => {
  const keychain = createKeychain({ tool: '/bin/false' });
  await expect(keychain.save('scores', 'key-12345')).rejects.toThrow('macOS did not allow');
});

test('removes an item, also when it is already gone', async () => {
  start({ items: [{ service: 'MovieFinder-GoogleDrive', account: 'bela', key: 'abc-12345' }] });
  const keychain = createKeychain({ tool });
  await keychain.remove('drive');
  await keychain.remove('drive');
  expect(content().items).toEqual([]);
});
