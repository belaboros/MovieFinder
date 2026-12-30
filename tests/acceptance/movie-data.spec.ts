import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { openStore } from '../../src/store/database.ts';
import { KEYS, startStandIn, type StandIn } from '../stand-in/server.ts';
import { fillStore, launchApp, newUserData, pressAtRest, standInEnv, type Launched } from './launch.ts';

const DAY = 24 * 60 * 60 * 1000;
let service: StandIn;
let running: Launched;
let userData: string;
const NAMES = { catalogue: 'MovieFinder-StreamingAvailability', scores: 'MovieFinder-MDBList' };

test.beforeEach(async () => {
  service = await startStandIn();
  userData = newUserData();
});
test.afterEach(async () => {
  await running.app.close();
  await service.close();
});

function putKeys(keys: Partial<typeof KEYS>): void {
  const items = Object.entries(keys).map(([id, key]) => ({ service: NAMES[id as keyof typeof NAMES], account: 'bela', key }));
  writeFileSync(join(userData, 'keychain.json'), JSON.stringify({ items, calls: [] }));
}
async function launch(): Promise<Page> {
  running = await launchApp({ userData, env: standInEnv(service, userData) });
  return running.window;
}
async function type(window: Page, name: string, key: string) {
  const row = window.getByRole('region', { name });
  await row.getByLabel(`${name} key`).fill(key);
  await row.getByRole('button', { name: 'Connect' }).click();
  return row;
}
const startDownload = (page: Page) =>
  page.evaluate(() => window.movieFinder.invoke('start_download', { country: 'nl' }));
const pages = () => service.requests.filter((r) => r.path.startsWith('/shows'));
const holdStore = () => service.hold('/shows/search/filters', (r) => r.query.catalogs === 'apple.rent,apple.buy');
const card = (window: Page, name: string) => window.getByRole('article', { name });
const next = (window: Page) => window.getByRole('button', { name: 'Continue' }).click();
const total = (window: Page) => window.getByRole('status', { name: 'Number of titles' });
/** The keyboard focus must be able to reach everything, and nothing may be cut off. */
const cutOff = (window: Page) =>
  window.evaluate(() => {
    const parts = [...document.querySelectorAll('.main, .side, .service, .browse, .grid')];
    return parts.filter((p) => p.scrollWidth > p.clientWidth || p.getBoundingClientRect().right > innerWidth).map((p) => p.className);
  });

test('DATA-6: the first start leads to a downloaded list', async () => {
  const window = await launch();
  await type(window, 'Streaming Availability', KEYS.catalogue);
  await type(window, 'MDBList', ` ${KEYS.scores}\n`);
  await next(window);
  await window.getByLabel('Home country').selectOption('Netherlands');
  await next(window);
  await expect(window.getByRole('heading', { name: 'What you like' })).toBeFocused();
  await next(window);
  await expect(window.getByRole('heading', { name: 'Scores you trust' })).toBeFocused();
  await window.getByRole('button', { name: 'Download movie data' }).click();
  await expect(window.getByRole('status', { name: 'Last change' })).toHaveText(/They match your preferences/);
  await expect(total(window)).toHaveText('33 of 68 titles');
  await expect(window.getByRole('checkbox', { name: 'Match my preferences' })).toBeChecked();
  await window.getByLabel('Search titles').fill('movie 00001');
  await expect(card(window, 'Invented movie 00001')).toContainText('81Invented movie 00001Movie, 1971Included');
  await expect(window.getByText('Refreshed today')).toBeVisible();
});

test('PREF-1: the country is asked before the download', async () => {
  putKeys(KEYS);
  const window = await launch();
  await window.getByRole('button', { name: 'Continue' }).click();
  await expect(window.getByLabel('Home country')).toHaveValue('');
  await expect(window.getByRole('option')).toHaveText(['Choose your country', 'Austria', 'Netherlands']);
  await expect(window.getByRole('button', { name: 'Continue' })).toBeDisabled();
  expect(pages()).toEqual([]);
});

test('P-25: keys from the Keychain are found', async () => {
  putKeys(KEYS);
  const window = await launch();
  for (const name of ['Streaming Availability', 'MDBList']) {
    const region = window.getByRole('region', { name });
    await expect(region.getByRole('status')).toHaveText('Connected');
    await expect(region).toContainText('Found in Keychain');
  }
  await expect(window.getByRole('button', { name: 'Continue' })).toBeEnabled();
});

test('P-25: a wrong key is explained', async () => {
  putKeys({ catalogue: KEYS.catalogue });
  const window = await launch();
  const region = await type(window, 'MDBList', 'wrong-key-123');
  await expect(region.getByRole('alert')).toHaveText('MDBList refused the key');
  await expect(region.getByLabel('MDBList key')).toHaveAttribute('type', 'password');
  await expect(window.getByRole('button', { name: 'Continue' })).toBeDisabled();
});

test('P-25: a key that is refused during the download can be repaired', async () => {
  putKeys(KEYS);
  service.fail({ path: '/shows/search/filters', status: 403, times: 1 });
  const window = await launch();
  await startDownload(window);
  await expect(window.getByRole('main').getByRole('alert')).toHaveText('Streaming Availability refused the key');
  await window.getByRole('region', { name: 'Streaming Availability' }).getByRole('button', { name: 'Change key' }).click();
  await type(window, 'Streaming Availability', KEYS.catalogue);
  await window.getByRole('button', { name: 'Continue download' }).click();
  await expect(total(window)).toHaveText(/68 titles$/);
});

test('DATA-8: a refused key leads to the keys in Preferences', async () => {
  putKeys({ catalogue: 'old-key-123', scores: KEYS.scores });
  fillStore(userData);
  const window = await launch();
  await window.getByRole('button', { name: 'Refresh movie data' }).click();
  await window.getByRole('button', { name: 'Look at the keys' }).click();
  await expect(window.getByRole('region', { name: 'Streaming Availability' })).toContainText('refused the key');
});

test('P-4: too few free requests are announced before a download', async () => {
  putKeys(KEYS);
  const store = openStore(join(userData, 'moviefinder.db'), () => new Date());
  for (let i = 0; i < 500; i++) store.countRequest('catalogue');
  store.close();
  const window = await launch();
  await next(window);
  await window.getByLabel('Home country').selectOption('Netherlands');
  await next(window);
  await next(window);
  await expect(window.getByText(/you have (500|49\d) left this month/)).toBeVisible();
});

test('DATA-6: included titles come first', async () => {
  putKeys(KEYS);
  const release = holdStore();
  const window = await launch();
  await startDownload(window);
  await expect(total(window)).toHaveText(/ of 23 titles$/);
  await expect(window.getByText('Movie list incomplete')).toBeVisible();
  await expect(window.getByText('Reading titles to rent or buy')).toBeVisible();
  release();
  await expect(total(window)).toHaveText(/ of 68 titles$/);
  await expect(window.getByText('Movie list incomplete')).toBeHidden();
});

test('DATA-6: an interrupted download continues at the next start', async () => {
  putKeys(KEYS);
  fillStore(userData, 3, { country: 'nl', lastRefresh: null, job: 'download', phase: 3, jobStarted: new Date().toISOString(), incomplete: true });
  const window = await launch();
  await expect(window.getByText('Movie list incomplete')).toBeHidden();
  await expect(window.getByText('Refreshed today')).toBeVisible();
  expect(pages().every((r) => r.query.catalogs === 'apple.rent,apple.buy')).toBe(true);
});

test('DATA-9: titles to rent or buy are marked', async () => {
  fillStore(userData);
  const window = await launch();
  await expect(card(window, 'Saved title 00001')).toContainText('Included');
  await expect(card(window, 'Saved title 00002')).toContainText('Rent or buy');
});

test('RUN-4: the keyboard stays on a title that a refresh moves', async () => {
  putKeys(KEYS);
  fillStore(userData, 40);
  const window = await launch();
  service.change('new', { id: '901', name: 'Added 901', kind: 'movie', year: 2026, options: ['rent'], tmdbId: 901 });
  const release = service.hold('/changes');
  await window.getByRole('button', { name: 'Refresh movie data' }).click();
  await window.getByLabel('Sort by').selectOption('Title');
  const list = window.getByRole('list', { name: 'Titles' });
  const columns = await list.evaluate((grid) => grid.firstElementChild?.childElementCount ?? 0);
  // The last one of the first row moves to the second row.
  const moved = card(window, `Saved title ${String(columns).padStart(5, '0')}`).getByRole('button', { name: /Show details/ });
  await moved.focus();
  release();
  await expect(card(window, 'Added 901')).toBeVisible();
  await expect(moved).toBeFocused();
});

test('DATA-8: a refresh shows new titles while the user browses', async () => {
  putKeys(KEYS);
  fillStore(userData, 500);
  const window = await launch();
  for (const id of ['901', '902']) {
    service.change('new', { id, name: `Added ${id}`, kind: 'movie', year: 2026, options: ['rent'], tmdbId: Number(id) });
  }
  const release = service.hold('/changes');
  await window.getByRole('button', { name: 'Refresh movie data' }).click();
  await expect(window.getByText('You can keep browsing.')).toBeVisible();
  await window.getByLabel('Sort by').selectOption('Title');
  await pressAtRest(card(window, 'Saved title 00001').getByRole('button', { name: /Show details/ }), 'End');
  await expect(card(window, 'Saved title 00500')).toBeInViewport();
  release();
  await expect(window.getByText('2 new titles')).toBeVisible();
  await expect(card(window, 'Saved title 00500')).toBeInViewport();
  await expect(window.getByLabel('Sort by')).toHaveValue('title');
  await window.getByRole('button', { name: 'Show them' }).click();
  await expect(window.getByRole('article')).toHaveCount(2);
  await expect(card(window, 'Added 901')).toContainText('New');
  await expect(total(window)).toHaveText('New since the last refresh: 2 of 502 titles');
  await window.getByRole('button', { name: 'Clear filters' }).click();
  await expect(total(window)).toHaveText('502 titles');
});

test('P-4: an old list is downloaded again, after asking', async () => {
  putKeys(KEYS);
  fillStore(userData, 3, { lastRefresh: new Date(Date.now() - 32 * DAY).toISOString() });
  const window = await launch();
  await window.getByRole('button', { name: 'Refresh movie data' }).click();
  await expect(window.getByRole('alertdialog')).toContainText('You have 1,000 of 1,000 left this month');
  expect(service.requests).toEqual([]);
  await window.getByRole('button', { name: 'Cancel' }).click();
  await window.getByRole('button', { name: 'Refresh movie data' }).click();
  await window.getByRole('button', { name: 'Download everything' }).click();
  await expect(total(window)).toHaveText(/68 titles$/);
});

test('STORE-2: the list works without the network', async () => {
  putKeys(KEYS);
  fillStore(userData);
  await service.close();
  const window = await launch();
  await expect(total(window)).toHaveText('3 titles');
  await window.getByRole('button', { name: 'Refresh movie data' }).click();
  await expect(window.getByRole('alert')).toHaveText('Streaming Availability cannot be reached. Check the network connection');
  await expect(total(window)).toHaveText('3 titles');
  service = await startStandIn();
});

test('Scores older than 7 days are gone at the next start', async () => {
  fillStore(userData, 3, {}, new Date(Date.now() - 7.1 * DAY));
  const window = await launch();
  await expect(window.getByText('Scores and styles have expired. Refresh to renew')).toBeVisible();
  await expect(card(window, 'Saved title 00001').getByRole('button', { name: /no score/ })).toBeVisible();
  await expect(window.getByRole('group', { name: 'Style' }).getByRole('button', { name: 'Spy' })).toBeDisabled();
  await expect(window.getByRole('group', { name: 'Genre' }).getByRole('button', { name: 'Drama' })).toBeEnabled();
});

test('MDBList is credited, with a link that opens in the browser', async () => {
  fillStore(userData);
  const window = await launch();
  await running.app.evaluate(({ shell }) => {
    shell.openExternal = async (address) => void (process.env.OPENED = address);
  });
  await window.getByRole('button', { name: 'Data via MDBList' }).click();
  await expect.poll(() => running.app.evaluate(() => process.env.OPENED)).toBe('https://mdblist.com/');
});

test('RUN-4: the setup works with the keyboard in a small window', async () => {
  const window = await launch();
  await running.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(800, 600));
  await expect(window.getByLabel('MDBList key')).toBeVisible();
  const press = async (key: string, times = 1) => {
    for (let i = 0; i < times; i++) await window.keyboard.press(key);
  };
  await window.getByLabel('Streaming Availability key').focus();
  await window.keyboard.type(KEYS.catalogue);
  await press('Enter');
  await expect(window.getByRole('region', { name: 'Streaming Availability' }).getByRole('status')).toHaveText('Connected');
  await window.getByLabel('MDBList key').focus();
  await window.keyboard.type(KEYS.scores);
  await press('Enter');
  await expect(window.getByRole('button', { name: 'Continue' })).toBeEnabled();
  expect(await cutOff(window)).toEqual([]);
  await press('Tab');
  while (!(await window.getByRole('button', { name: 'Continue' }).evaluate((b) => b === document.activeElement))) await press('Tab');
  await press('Enter');
  await expect(window.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(window.getByRole('option', { name: 'Netherlands' })).toBeAttached();
  await press('Tab');
  await window.keyboard.type('Neth');
  await expect(window.getByLabel('Home country')).toHaveValue('nl');
  expect(await cutOff(window)).toEqual([]);
  for (const heading of ['What you like', 'Scores you trust', 'Download movie data']) {
    const go = window.getByRole('button', { name: heading === 'Download movie data' ? heading : 'Continue' });
    for (let i = 0; i < 60 && !(await go.evaluate((b) => b === document.activeElement)); i++) await press('Tab');
    await press('Enter');
    if (heading === 'Download movie data') break;
    await expect(window.getByRole('heading', { name: heading })).toBeFocused();
    expect(await cutOff(window)).toEqual([]);
  }
  await expect(total(window)).toHaveText(/68 titles$/);
  expect(await cutOff(window)).toEqual([]);
});

test('Security: keys never reach the window or the log', async () => {
  putKeys(KEYS);
  const window = await launch();
  await startDownload(window);
  await expect(total(window)).toHaveText(/68 titles$/);
  await window.getByRole('button', { name: 'Preferences', exact: true }).click();
  await expect(window.getByRole('region', { name: 'MDBList' })).toContainText('Connected');
  expect(await window.content()).not.toContain('stand-in-');
  const files = await running.app.evaluate(({ app }) => app.getPath('userData'));
  const { readdirSync, readFileSync } = await import('node:fs');
  for (const name of readdirSync(files).filter((n) => /^moviefinder/.test(n))) {
    expect(readFileSync(join(files, name)).includes('stand-in-'), name).toBe(false);
  }
});
