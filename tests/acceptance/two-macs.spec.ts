import { expect, test } from '@playwright/test';
import { ACCOUNT, CLIENT } from '../stand-in/google.ts';
import { KEYS } from '../stand-in/server.ts';
import { changeInDrive, entriesIn, Mac, newWorld, type World } from './mac.ts';

let world: World;
let first: Mac;
test.beforeEach(async () => {
  world = await newWorld();
  first = new Mac(world);
  await first.start();
  await first.connect();
});
test.afterEach(() => world.close());

const mark = (mac: Mac, name: string, label: string) => mac.window.getByRole('button', { name: `${name} ${label}`, exact: true });
const question = (mac: Mac) => mac.window.getByRole('alertdialog');

async function signIn(mac: Mac): Promise<void> {
  const row = mac.window.getByRole('main').getByRole('region', { name: 'Google Drive' });
  await row.getByLabel('Client ID').fill(CLIENT.id);
  await row.getByLabel('Client secret').fill(CLIENT.secret);
  await row.getByRole('button', { name: 'Sign in with Google' }).click();
  await expect(row).toContainText(`Connected as ${ACCOUNT}`);
}

test('P-17: a new Mac continues from Drive, without a new download', async () => {
  await mark(first, 'Saved title 00001', 'on watchlist').click();
  await first.invoke('change_entry', { id: '2', change: { rating: 4 } });
  await first.quit();
  world.service.requests.length = 0;

  const second = new Mac(world, { empty: true, keys: false });
  const window = await second.start();
  await signIn(second);
  await expect(window.getByText('came back from Google Drive')).toBeVisible();
  await expect(window.getByRole('button', { name: 'Continue' })).toBeDisabled();
  for (const [name, key] of [['Streaming Availability', KEYS.catalogue], ['MDBList', KEYS.scores]] as const) {
    const row = window.getByRole('region', { name });
    await row.getByLabel(`${name} key`).fill(key);
    await row.getByRole('button', { name: 'Connect' }).click();
  }
  await window.getByRole('button', { name: 'Continue' }).click();
  await expect(window.getByRole('status', { name: 'Last change' })).toContainText('Welcome back');
  await expect(mark(second, 'Saved title 00001', 'on watchlist')).toHaveAttribute('aria-pressed', 'true');
  await expect(window.getByRole('article', { name: 'Saved title 00002' })).toContainText('You: 4/5');
  await expect.poll(() => world.service.requests.some((r) => r.path.includes('/media-info') || r.path.includes('tmdb'))).toBe(true);
  expect(world.service.requests.filter((r) => r.path.startsWith('/shows'))).toEqual([]);
});

test('RUN-1: the second Mac asks before it takes over, and no change is lost', async () => {
  const second = new Mac(world);
  await second.start();
  await second.invoke('connect_drive', CLIENT);
  await expect(question(second)).toContainText('MovieFinder is open on');
  await expect(second.invoke('change_entry', { id: '3', change: { mark: 'watched', on: true } })).rejects.toThrow('MovieFinder is open on');
  await mark(first, 'Saved title 00001', 'on watchlist').click();

  await question(second).getByRole('button', { name: 'Use it here' }).click();
  await expect(question(second)).toBeHidden();
  await expect(question(first)).toContainText('MovieFinder is open on');
  await mark(second, 'Saved title 00003', 'watched').click();
  await second.quit();

  await question(first).getByRole('button', { name: 'Use it here' }).click();
  await first.rest();
  await expect(mark(first, 'Saved title 00003', 'watched')).toHaveAttribute('aria-pressed', 'true');
  expect(Object.keys(entriesIn(world.google))).toEqual(['1', '3']);
});

test('RUN-1: Exit leaves the other Mac in charge', async () => {
  const second = new Mac(world);
  await second.start();
  await second.invoke('connect_drive', CLIENT);
  const ended = second.ended();
  await question(second).getByRole('button', { name: 'Exit' }).click();
  await ended;
  await mark(first, 'Saved title 00001', 'on watchlist').click();
  await expect(question(first)).toBeHidden();
  await first.invoke('synchronize');
  await first.rest();
});

test('STORE-4: another country chosen on another Mac waits for the user', async () => {
  changeInDrive(world.google, (data) => {
    data.country = 'be';
    data.countryChanged = new Date(Date.now() + 1000).toISOString();
  });
  await first.invoke('synchronize');
  const notice = first.window.getByText('You chose Belgium on another Mac');
  await expect(notice).toBeVisible();
  await first.window.getByRole('button', { name: 'Download the titles for Belgium' }).click();
  await expect(question(first)).toContainText('A full download needs about 600 requests');
  await question(first).getByRole('button', { name: 'Cancel' }).click();
  await first.window.getByRole('button', { name: 'keep Netherlands' }).click();
  await expect(notice).toBeHidden();
  expect(world.service.requests.filter((r) => r.path.startsWith('/shows'))).toEqual([]);
});

test('RUN-1: "Use it here" also works when the sign-in has ended', async () => {
  const second = new Mac(world);
  await second.start();
  await second.invoke('connect_drive', CLIENT);
  await expect(question(second)).toContainText('MovieFinder is open on');
  world.google.endSignIns();
  await question(second).getByRole('button', { name: 'Use it here' }).click();
  await expect(question(second)).toBeHidden();
  await mark(second, 'Saved title 00001', 'on watchlist').click();
  await expect(second.window.getByRole('button', { name: 'Sign in again' })).toBeVisible();
});
