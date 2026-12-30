import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { FIRST_PREFERENCES } from '../../src/domain/preferences.ts';
import { ACCOUNT, CLIENT } from '../stand-in/google.ts';
import { catalogueIn, changeInDrive, entriesIn, Mac, myDataIn, newWorld, type World } from './mac.ts';

let world: World;
let mac: Mac;
test.beforeEach(async () => {
  world = await newWorld();
  mac = new Mac(world);
});
test.afterEach(() => world.close());

const row = () => mac.window.getByRole('region', { name: 'Google Drive' }).and(mac.window.getByRole('main').getByRole('region'));
const panel = () => mac.window.getByRole('complementary').getByRole('region', { name: 'Google Drive' });
const press = (name: string) => row().getByRole('button', { name }).click();
const question = () => mac.window.getByRole('alertdialog');
const mark = (name: string, label: string) => mac.window.getByRole('button', { name: `${name} ${label}`, exact: true });
const openPreferences = () => mac.window.getByRole('button', { name: 'Preferences', exact: true }).click();
async function signIn(): Promise<void> {
  await row().getByLabel('Client ID').fill(CLIENT.id);
  await row().getByLabel('Client secret').fill(CLIENT.secret);
  await press('Sign in with Google');
}
/** As another Mac would do, in the future, so that it is newer for certain. */
const markElsewhere = (id: string) =>
  changeInDrive(world.google, (data) => {
    const changed = new Date(Date.now() + 1000).toISOString();
    data.entries = [...data.entries.filter((e) => e.id !== id), { id, watched: true, rating: 5, onWatchlist: false, onBlacklist: false, changed }];
  });

test('STORE-6: connect Google Drive in Preferences', async () => {
  await mac.start();
  await expect(panel()).toContainText('Your lists are only on this Mac');
  await panel().getByRole('button', { name: 'Connect Google Drive' }).click();
  await signIn();
  await expect(row()).toContainText(`Connected as ${ACCOUNT}. Synchronized today at`);
  await expect(panel()).toContainText('Synchronized today at');
});

test('STORE-6: the sign-in can be cancelled, and a wrong client ID is explained', async () => {
  world.google.user.answer = 'leave';
  await mac.start();
  await openPreferences();
  await signIn();
  await expect(row()).toContainText('Finish the sign-in in your browser');
  await press('Cancel');
  await expect(row().getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await row().getByLabel('Client ID').fill('something else');
  await row().getByLabel('Client secret').fill('x');
  await press('Sign in with Google');
  await expect(row().getByRole('alert')).toHaveText('A client ID ends with .apps.googleusercontent.com');
});

test('STORE-5: synchronize at any time, while browsing goes on', async () => {
  await mac.start();
  await mac.connect();
  await mark('Saved title 00001', 'on watchlist').click();
  await expect(panel()).toContainText('Not in Google Drive yet');
  const release = world.google.hold('PATCH /upload');
  await panel().getByRole('button', { name: 'Synchronize now' }).click();
  await expect(panel()).toContainText('Synchronizing with Google Drive');
  await mark('Saved title 00002', 'watched').click();
  release();
  await expect(panel()).toContainText('Not in Google Drive yet');
  expect(entriesIn(world.google)).toEqual({ '1': { watched: false, rating: null, onWatchlist: true, onBlacklist: false } });
  await panel().getByRole('button', { name: 'Synchronize now' }).click();
  await expect(panel()).toContainText('Synchronized today at');
  expect(Object.keys(entriesIn(world.google))).toEqual(['1', '2']);
});

test('STORE-3 and P-15: the copy has all my data, but no scores, styles or keys', async () => {
  await mac.start();
  await mac.connect();
  await mac.invoke('change_entry', { id: '1', change: { rating: 4 } });
  await mac.invoke('change_entry', { id: '2', change: { mark: 'blacklist', on: true } });
  await mac.invoke('save_preferences', { ...FIRST_PREFERENCES, genres: ['Drama'], combine: 'or' });
  await mac.invoke('synchronize');
  expect(entriesIn(world.google)).toEqual({
    '1': { watched: true, rating: 4, onWatchlist: false, onBlacklist: false },
    '2': { watched: false, rating: null, onWatchlist: false, onBlacklist: true },
  });
  expect(myDataIn(world.google)).toMatchObject({ country: 'nl', preferences: { genres: ['Drama'], combine: 'or' } });
  expect(catalogueIn(world.google)).toContain('Saved title 00003');
  const everything = catalogueIn(world.google) + JSON.stringify(myDataIn(world.google));
  expect(everything).not.toMatch(/"styles":\["|rottenTomatoes|"imdb":70,|stand-in-|refresh-|GOCSPX/);
  for (const name of readdirSync(mac.userData).filter((n) => /^moviefinder/.test(n))) {
    expect(readFileSync(join(mac.userData, name)).toString('latin1'), name).not.toMatch(/refresh-[0-9a-f]|access-[0-9a-f]|GOCSPX/);
  }
});

test('UJ-1: newer data from Drive appears after the start', async () => {
  await mac.start();
  await mac.connect();
  await mac.quit();
  markElsewhere('2');
  const release = world.google.hold('GET /drive/v3/files');
  await mac.start();
  await expect(mark('Saved title 00002', 'watched')).toHaveAttribute('aria-pressed', 'false');
  release();
  await expect(mark('Saved title 00002', 'watched')).toHaveAttribute('aria-pressed', 'true');
  await expect(mac.window.getByRole('article', { name: 'Saved title 00002' })).toContainText('You: 5/5');
});

test('UJ-3: replace the copy in Drive after a warning', async () => {
  await mac.start();
  await mac.connect();
  markElsewhere('2');
  await openPreferences();
  await press('Replace the copy in Google Drive');
  await expect(question()).toContainText('There is 1 newer change to your lists in Google Drive. It will be lost.');
  await question().getByRole('button', { name: 'Cancel' }).click();
  expect(entriesIn(world.google)['2']).toMatchObject({ rating: 5 });
  await press('Replace the copy in Google Drive');
  await question().getByRole('button', { name: 'Replace the copy' }).click();
  await expect(question()).toBeHidden();
  expect(entriesIn(world.google)['2']).toMatchObject({ watched: false, rating: null });
});

test('UJ-3: replace the data on this Mac after a warning', async () => {
  await mac.start();
  await mac.connect();
  await mark('Saved title 00001', 'on watchlist').click();
  await openPreferences();
  await press('Replace the data on this Mac');
  await expect(question()).toContainText('There is 1 newer change to your lists on this Mac. It will be lost.');
  await question().getByRole('button', { name: 'Replace my data' }).click();
  await expect(question()).toBeHidden();
  await mac.window.getByRole('button', { name: 'Browse', exact: true }).click();
  await expect(mark('Saved title 00001', 'on watchlist')).toHaveAttribute('aria-pressed', 'false');
});

test('UJ-3: a change that arrives after the warning leads to a new warning', async () => {
  await mac.start();
  await mac.connect();
  await openPreferences();
  await press('Replace the copy in Google Drive');
  await expect(question()).toContainText('Nothing newer is lost');
  markElsewhere('3');
  await question().getByRole('button', { name: 'Replace the copy' }).click();
  await expect(question()).toContainText('There is 1 newer change');
  expect(entriesIn(world.google)['3']).toMatchObject({ rating: 5 });
});

test('UJ-3: a replacement that fails says so, and changes nothing', async () => {
  await mac.start();
  await mac.connect();
  markElsewhere('2');
  await openPreferences();
  await press('Replace the copy in Google Drive');
  world.google.fail({ request: 'PATCH /upload', status: 403, reason: 'storageQuotaExceeded' });
  await question().getByRole('button', { name: 'Replace the copy' }).click();
  await expect(question().getByRole('alert').last()).toHaveText('Google Drive has no space left. Nothing was replaced.');
  await question().getByRole('button', { name: 'Cancel' }).click();
  expect(entriesIn(world.google)['2']).toMatchObject({ rating: 5 });
});

test('STORE-6: a sign-in that has ended can be renewed, and nothing is lost', async () => {
  await mac.start();
  await mac.connect();
  world.google.endSignIns();
  await mark('Saved title 00001', 'on watchlist').click();
  await panel().getByRole('button', { name: 'Synchronize now' }).click();
  await expect(panel().getByRole('alert')).toHaveText('Google Drive needs you to sign in again');
  await panel().getByRole('button', { name: 'Sign in again' }).click();
  await press('Sign in again');
  await expect(row()).toContainText('Synchronized today at');
  expect(entriesIn(world.google)['1']).toMatchObject({ onWatchlist: true });
});

test('STORE-6: after disconnecting, the files stay in Drive', async () => {
  await mac.start();
  await mac.connect();
  await openPreferences();
  await press('Disconnect');
  await expect(row()).toContainText('Disconnected. The files stay in your Google Drive.');
  expect(world.google.file('my-data.json')).toBeDefined();
  await expect(panel()).toContainText('Your lists are only on this Mac');
});

test('RUN-4: Google Drive works with the keyboard', async () => {
  const window = await mac.start();
  await openPreferences();
  await row().getByLabel('Client ID').focus();
  await window.keyboard.type(CLIENT.id);
  await window.keyboard.press('Tab');
  await window.keyboard.type(CLIENT.secret);
  await window.keyboard.press('Enter');
  await expect(row()).toContainText('Synchronized today at');
  await expect(row().getByRole('button', { name: 'Synchronize now' })).toBeFocused();
  await row().getByRole('button', { name: 'Replace the copy in Google Drive' }).focus();
  await window.keyboard.press('Enter');
  await expect(question().getByRole('button', { name: 'Cancel' })).toBeFocused();
  await window.keyboard.press('Escape');
  await expect(row().getByRole('button', { name: 'Replace the copy in Google Drive' })).toBeFocused();
});
