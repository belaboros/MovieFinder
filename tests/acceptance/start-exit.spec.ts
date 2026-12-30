import { expect, test } from '@playwright/test';
import { entriesIn, Mac, newWorld, type World } from './mac.ts';
import { fillStore } from './launch.ts';

const DAY = 24 * 60 * 60 * 1000;
let world: World;
let mac: Mac;
test.beforeEach(async () => {
  world = await newWorld();
  mac = new Mac(world);
});
test.afterEach(() => world.close());

const question = () => mac.window.getByRole('alertdialog');
const answer = (name: string) => question().getByRole('button', { name }).click();
const refreshes = () => world.service.requests.filter((r) => r.path.startsWith('/changes') || r.path.startsWith('/shows'));
const markFirst = () => mac.window.getByRole('button', { name: 'Saved title 00001 on watchlist', exact: true }).click();
const ON_WATCHLIST = { '1': { watched: false, rating: null, onWatchlist: true, onBlacklist: false } };

test('DATA-7: asks at the start whether to refresh', async () => {
  fillStore(mac.userData, 3, { lastRefresh: new Date(Date.now() - 2 * DAY).toISOString() });
  await mac.start({ keepQuestion: true });
  await expect(question()).toContainText('Refresh the movie data?');
  await expect(question()).toContainText('Refreshed 2 days ago');
  await answer('Not now');
  await expect(question()).toBeHidden();
  expect(refreshes()).toEqual([]);
  await mac.quit();
  await mac.start({ keepQuestion: true });
  await answer('Refresh');
  await expect.poll(() => refreshes().length).toBeGreaterThan(0);
});

test('DATA-7: a list older than 31 days needs a full download, which is announced', async () => {
  fillStore(mac.userData, 3, { lastRefresh: new Date(Date.now() - 40 * DAY).toISOString() });
  await mac.start({ keepQuestion: true });
  await expect(question()).toContainText('A full download needs about 600 requests');
  await answer('Cancel');
  expect(refreshes()).toEqual([]);
});

for (const [way, leave] of [
  ['Cmd+Q', () => mac.askToQuit()],
  ['closing the window', () => void mac.running.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close()).catch(() => {})],
] as const) {
  test(`UJ-2: uploads at exit without a question, with ${way}`, async () => {
    await mac.start();
    await mac.connect();
    await markFirst();
    const release = world.google.hold('PATCH /upload');
    leave();
    await expect(question()).toContainText('Uploading to Google Drive');
    await expect(question().getByRole('button')).toHaveCount(0);
    const ended = mac.ended();
    release();
    await ended;
    expect(entriesIn(world.google)).toEqual(ON_WATCHLIST);
  });
}

test('UJ-2: with nothing to upload, the app ends at once', async () => {
  await mac.start();
  await mac.connect();
  const before = world.google.requests.filter((r) => r.startsWith('PATCH /upload')).length;
  await mac.quit();
  expect(world.google.requests.filter((r) => r.startsWith('PATCH /upload'))).toHaveLength(before);
  expect(world.google.file('in-use.json')?.appProperties.computer).toBeUndefined();
});

test('UJ-2: without Google Drive, the app ends at once', async () => {
  await mac.start();
  await markFirst();
  await mac.quit();
  expect(world.google.requests).toEqual([]);
});

test('UJ-2: a slow upload can be left or cancelled, and the next start uploads (P-16)', async () => {
  await mac.start();
  await mac.connect();
  await markFirst();
  const release = world.google.hold('PATCH /upload');
  mac.askToQuit();
  await expect(question()).toContainText('This takes longer than usual', { timeout: 8000 });
  await answer('Cancel');
  await expect(question()).toBeHidden();
  mac.askToQuit();
  await expect(question()).toContainText('This takes longer than usual', { timeout: 8000 });
  const ended = mac.ended();
  await answer('Exit without uploading');
  await ended;
  release();
  await mac.start();
  await mac.rest();
  expect(entriesIn(world.google)).toEqual(ON_WATCHLIST);
});

test('UJ-2: an upload that fails at exit can be tried again', async () => {
  await mac.start();
  await mac.connect();
  await markFirst();
  world.google.fail({ request: 'PATCH /upload', status: 403, reason: 'storageQuotaExceeded' });
  mac.askToQuit();
  await expect(question()).toContainText('Not in Google Drive yet');
  await expect(question().getByRole('alert')).toHaveText('Google Drive has no space left');
  await expect(question().getByRole('button')).toHaveText(['Try again', 'Exit without uploading', 'Cancel']);
  const ended = mac.ended();
  await answer('Try again');
  await ended;
  expect(entriesIn(world.google)).toEqual(ON_WATCHLIST);
});

test('P-16: after a crash, the next start uploads', async () => {
  await mac.start();
  await mac.connect();
  await markFirst();
  await expect.poll(async () => (await mac.status()).waiting.myData).toBe(true);
  await mac.kill();
  await mac.start();
  await mac.rest();
  expect(entriesIn(world.google)).toEqual(ON_WATCHLIST);
});

test('P-13: without a connection, the app opens at once and can be used', async () => {
  await mac.start();
  await mac.connect();
  await mac.quit();
  await world.google.close();
  await mac.start();
  await markFirst();
  const panel = mac.window.getByRole('complementary').getByRole('region', { name: 'Google Drive' });
  await expect(panel.getByRole('alert')).toContainText('Google Drive cannot be reached');
  await expect(panel).toContainText('Not in Google Drive yet');
});

test('UJ-2: exit during a refresh uploads my data, and the next start offers the refresh again', async () => {
  fillStore(mac.userData, 3, { lastRefresh: new Date(Date.now() - 2 * DAY).toISOString() });
  await mac.start();
  await mac.connect();
  await markFirst();
  const release = world.service.hold('/changes');
  await mac.window.getByRole('button', { name: 'Refresh movie data' }).click();
  await expect.poll(() => refreshes().length).toBeGreaterThan(0);
  await mac.quit();
  release();
  expect(entriesIn(world.google)).toEqual(ON_WATCHLIST);
  await mac.start({ keepQuestion: true });
  await answer('Refresh');
  await expect(mac.window.getByText('Refreshed today')).toBeVisible();
});
