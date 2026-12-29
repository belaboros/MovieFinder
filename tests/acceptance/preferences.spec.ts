import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { KEYS, startStandIn, type StandIn } from '../stand-in/server.ts';
import { fillWith, launchApp, newUserData, standInEnv, type Launched } from './launch.ts';

let running: Launched;
let service: StandIn;
let userData: string;
test.beforeEach(async () => {
  service = await startStandIn();
  userData = newUserData();
  const items = [
    { service: 'MovieFinder-StreamingAvailability', account: 'bela', key: KEYS.catalogue },
    { service: 'MovieFinder-MDBList', account: 'bela', key: KEYS.scores },
  ];
  writeFileSync(join(userData, 'keychain.json'), JSON.stringify({ items, calls: [] }));
});
test.afterEach(async () => {
  await running.app.close();
  await service.close();
});

const launch = async (): Promise<Page> => {
  running = await launchApp({ userData, env: standInEnv(service, userData) });
  return running.window;
};
/** Combined score of Alpha: 80. Beta: 60. Gamma: 90. */
async function start(): Promise<Page> {
  fillWith(userData, [
    { name: 'Alpha', genres: ['Comedy'], scores: { imdb: 60, tomatometer: 100 } },
    { name: 'Beta', genres: ['Drama'], styles: ['spy'], scores: { imdb: 50, tomatometer: 70 } },
    { name: 'Gamma', genres: ['Crime'], scores: { imdb: 90 } },
  ]);
  const window = await launch();
  await open(window, 'Preferences');
  return window;
}
const open = (window: Page, name: string) => window.getByRole('button', { name, exact: true }).click();
const matching = (window: Page) => window.getByRole('status', { name: 'Matching titles' });
const slider = (window: Page, name: string) => window.getByRole('slider', { name: `Lowest ${name} score` });
const country = (window: Page) => window.getByRole('region', { name: 'Home country' });
const asked = (path: string) => service.requests.filter((request) => request.path === path).length;
async function set(window: Page, name: string, value: number) {
  await slider(window, name).fill(String(value));
  await slider(window, name).blur();
}

test('PREF-3 and PREF-4: choose genres and styles', async () => {
  const window = await start();
  await window.getByRole('checkbox', { name: 'IMDb' }).uncheck();
  await window.getByRole('checkbox', { name: 'Tomatometer' }).uncheck();
  await expect(matching(window)).toHaveText('3 of 3 titles match your preferences');
  await window.getByRole('button', { name: 'Comedy' }).click();
  await expect(matching(window)).toHaveText('1 of 3 titles match your preferences');
  await window.getByRole('button', { name: 'Spy' }).click();
  await expect(matching(window)).toHaveText('2 of 3 titles match your preferences');
  await window.getByRole('button', { name: 'Show these titles' }).click();
  await expect(window.getByRole('article')).toHaveCount(2);
  await expect(window.getByRole('checkbox', { name: 'Match my preferences' })).toBeChecked();
  await expect(window.getByText('Comedy, Spy. At least Popcornmeter 70% and TMDB 7.0 and Metacritic 60.')).toBeVisible();
  await running.app.close();
  const again = await launch();
  await open(again, 'Preferences');
  await expect(again.getByRole('button', { name: 'Comedy' })).toHaveAttribute('aria-pressed', 'true');
  await expect(matching(again)).toHaveText('2 of 3 titles match your preferences');
});

test('PREF-5: choose scores and minimums', async () => {
  const window = await start();
  await expect(matching(window)).toHaveText('1 of 3 titles match your preferences');
  await set(window, 'IMDb', 60);
  await expect(matching(window)).toHaveText('2 of 3 titles match your preferences');
  await window.getByRole('checkbox', { name: 'Tomatometer' }).uncheck();
  await expect(slider(window, 'Tomatometer')).toBeDisabled();
  await open(window, 'Browse');
  await expect(window.getByRole('button', { name: /^Alpha.*combined score 60/ })).toBeVisible();
});

test('PREF-6: AND or OR', async () => {
  const window = await start();
  await window.getByRole('button', { name: 'Any of these (OR)' }).click();
  await expect(matching(window)).toHaveText('2 of 3 titles match your preferences');
  await open(window, 'Browse');
  await expect(window.getByText(/At least IMDb 7.0 or Tomatometer 75% or/)).toBeVisible();
});

test('P-14: all five scores are on at the start', async () => {
  const window = await start();
  const scores = window.getByRole('region', { name: 'Scores you trust' });
  await expect(scores.locator('.score-row')).toHaveText([
    'IMDb7.0 or more',
    'Tomatometer75% or more',
    'Popcornmeter70% or more',
    'TMDB7.0 or more',
    'Metacritic60 or more',
  ]);
  for (const box of await scores.getByRole('checkbox').all()) await expect(box).toBeChecked();
});

test('Setup asks for taste and scores', async () => {
  const window = await launch();
  const heading = (name: string) => expect(window.getByRole('heading', { level: 1, name })).toBeVisible();
  const next = () => open(window, 'Continue');
  const back = () => open(window, 'Back');
  await expect(window.getByRole('listitem')).toHaveText([
    'Connect your services',
    'Country and services',
    'What you like',
    'Scores you trust',
    'Download movie data',
  ]);
  await next();
  await window.getByLabel('Home country').selectOption('Austria');
  await next();
  await heading('What you like');
  await window.getByRole('button', { name: 'Drama' }).click();
  await next();
  await heading('Scores you trust');
  await window.getByRole('checkbox', { name: 'TMDB' }).uncheck();
  await back();
  await expect(window.getByRole('button', { name: 'Drama' })).toHaveAttribute('aria-pressed', 'true');
  await back();
  await expect(window.getByLabel('Home country')).toHaveValue('at');
  expect(asked('/countries')).toBe(1);
  await next();
  await next();
  await expect(window.getByRole('checkbox', { name: 'TMDB' })).not.toBeChecked();
  await open(window, 'Download movie data');
  await expect(window.getByText(/^Drama\. At least .* and Metacritic 60\.$/)).toBeVisible();
});

test('Preferences that cannot be saved go back, with a message', async () => {
  const window = await start();
  await running.app.evaluate(({ ipcMain }) => {
    const channel = 'moviefinder:invoke';
    const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...all: unknown[]) => unknown> })._invokeHandlers;
    const usual = handlers.get(channel)!;
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (event, name, input) => (name === 'save_preferences' ? { ok: false, error: 'the disk is full' } : usual(event, name, input)));
  });
  await window.getByRole('button', { name: 'Comedy' }).click();
  await expect(window.getByRole('status', { name: 'Last change' })).toContainText('not saved: the disk is full');
  await expect(window.getByRole('button', { name: 'Comedy' })).toHaveAttribute('aria-pressed', 'false');
});

async function changeToAustria(window: Page) {
  await open(window, 'Change country');
  await country(window).getByLabel('Home country').selectOption('Austria');
  await open(window, 'Change to this country');
  await expect(window.getByRole('alertdialog')).toContainText(/about 600 requests\. You have 99\d of 1,000 left this month/);
  await window.getByRole('alertdialog').getByRole('button', { name: 'Change country' }).click();
}

test('PREF-1: change the country', async () => {
  const window = await start();
  await open(window, 'Browse');
  await window.getByRole('button', { name: 'Alpha on watchlist' }).click();
  await expect(window.getByRole('button', { name: 'Alpha on watchlist' })).toHaveAttribute('aria-pressed', 'true');
  await open(window, 'Preferences');
  const release = service.hold('/shows/search/filters');
  await changeToAustria(window);
  await expect(country(window)).toContainText('Downloading the titles for Austria. Until then, you see the titles for Netherlands.');
  await open(window, 'Browse');
  await expect(window.getByText('These are the titles for Netherlands.')).toBeVisible();
  await expect(window.getByRole('article')).toHaveCount(3);
  release();
  await expect(window.getByText('These are the titles for Netherlands.')).toBeHidden();
  await expect(window.getByRole('status', { name: 'Number of titles' })).toHaveText('68 titles');
  await open(window, 'Watchlist');
  await expect(window.getByRole('article')).toHaveCount(1);
  await open(window, 'Preferences');
  await expect(country(window)).toContainText('Austria');
});

test('Going back to the old country', async () => {
  const window = await start();
  service.fail({ path: '/shows/search/filters', status: 403 });
  await changeToAustria(window);
  await expect(country(window)).toContainText('The titles for Austria are not complete yet.');
  const before = service.requests.length;
  await open(window, 'Keep Netherlands');
  await expect(country(window).getByRole('button', { name: 'Change country' })).toBeVisible();
  await expect(country(window)).toContainText('Netherlands');
  await expect(window.getByRole('button', { name: 'Refresh movie data' })).toBeVisible();
  expect(service.requests).toHaveLength(before);
});

test('RUN-4: preferences work with the keyboard', async () => {
  const window = await start();
  const tabTo = async (target: ReturnType<Page['getByRole']>) => {
    for (let i = 0; i < 60 && !(await target.evaluate((el) => el === document.activeElement)); i++) await window.keyboard.press('Tab');
    await expect(target).toBeFocused();
  };
  await tabTo(slider(window, 'IMDb'));
  for (let i = 0; i < 10; i++) await window.keyboard.press('ArrowLeft');
  await expect(slider(window, 'IMDb')).toHaveAttribute('aria-valuetext', '6.0');
  await expect(matching(window)).toHaveText('2 of 3 titles match your preferences');
  await tabTo(window.getByRole('button', { name: 'Any of these (OR)' }));
  await window.keyboard.press('Space');
  await expect(matching(window)).toHaveText('2 of 3 titles match your preferences');
  await expect(window.getByRole('button', { name: 'Any of these (OR)' })).toHaveAttribute('aria-pressed', 'true');
});
