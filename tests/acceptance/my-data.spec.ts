import { expect, test, type Page } from '@playwright/test';
import { KEYS, startStandIn } from '../stand-in/server.ts';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fillWith, launchApp, newUserData, standInEnv, type Launched } from './launch.ts';

let running: Launched;
let userData: string;
test.beforeEach(async () => {
  userData = newUserData();
  fillWith(userData, [
    { name: 'Alpha', scores: { imdb: 90, tomatometer: 81, tmdb: 77 } },
    { name: 'Beta', scores: { imdb: 80 } },
    { name: 'Gamma', scores: { imdb: 70 } },
  ]);
  running = await launchApp({ userData });
});
test.afterEach(async () => {
  await running.app.close().catch(() => undefined);
});

const card = (name: string) => running.window.getByRole('article', { name });
const mark = (name: string, label: 'watched' | 'on watchlist' | 'on blacklist') =>
  running.window.getByRole('button', { name: `${name} ${label}`, exact: true });
const details = () => running.window.getByRole('complementary', { name: 'Title details' });
const change = () => running.window.getByRole('status', { name: 'Last change' });
const undo = () => change().getByRole('button', { name: 'Undo' }).click();
const pressed = (name: string, label: Parameters<typeof mark>[1], on = true) =>
  expect(mark(name, label)).toHaveAttribute('aria-pressed', String(on));
const openView = (name: string) => running.window.getByRole('button', { name, exact: true }).click();
const openDetails = (name: string) => card(name).getByRole('button', { name: /Show details/ }).click();
async function shows(window: Page, ...names: string[]) {
  await expect(window.getByRole('article')).toHaveCount(names.length);
  for (const name of names) await expect(card(name)).toBeVisible();
}
async function restart() {
  await running.app.close();
  running = await launchApp({ userData });
}

test('USER-1: mark as watched', async () => {
  await mark('Alpha', 'watched').click();
  await openDetails('Beta');
  await details().getByRole('button', { name: 'Mark as watched' }).click();
  await expect(change()).toContainText('Beta marked as watched');
  await restart();
  await openView('Watched');
  await shows(running.window, 'Alpha', 'Beta');
  await openView('Browse');
  await running.window.getByRole('checkbox', { name: 'Hide watched' }).check();
  await shows(running.window, 'Gamma');
});

test('USER-2: rate from 1 to 5', async () => {
  await openDetails('Alpha');
  const star = (stars: number) => details().getByRole('button', { name: `${stars} out of 5` });
  for (const stars of [1, 2, 3, 4, 5]) {
    await star(stars).click();
    await expect(card('Alpha')).toContainText(`You: ${stars}/5`);
  }
  await pressed('Alpha', 'watched');
  await star(5).click();
  await expect(card('Alpha')).not.toContainText('You:');
  await pressed('Alpha', 'watched');
});

test('USER-3: keep a watchlist', async () => {
  await mark('Alpha', 'on watchlist').click();
  await mark('Beta', 'on watchlist').click();
  await expect(running.window.getByRole('button', { name: 'Watchlist', exact: true })).toHaveAccessibleDescription('2 titles');
  await openView('Watchlist');
  await shows(running.window, 'Alpha', 'Beta');
  await mark('Alpha', 'watched').click();
  await shows(running.window, 'Beta');
});

test('USER-4, P-21: blacklist movies and series', async () => {
  await mark('Alpha', 'on watchlist').click();
  await pressed('Alpha', 'on watchlist');
  await mark('Alpha', 'on blacklist').click(); // A series.
  await mark('Beta', 'on blacklist').click(); // A movie.
  await shows(running.window, 'Gamma');
  await expect(running.window.getByRole('status', { name: 'Number of titles' })).toHaveText('1 title, 2 blacklisted hidden');
  await openView('Watchlist');
  await expect(running.window.getByRole('heading', { name: 'Nothing here yet' })).toBeVisible();
  await openView('Blacklist');
  await shows(running.window, 'Alpha', 'Beta');
  await mark('Alpha', 'on blacklist').click();
  await shows(running.window, 'Beta');
});

test('USER-5: show blacklisted titles', async () => {
  await mark('Alpha', 'on blacklist').click();
  await shows(running.window, 'Beta', 'Gamma');
  await running.window.getByRole('checkbox', { name: 'Hide blacklisted' }).uncheck();
  await expect(card('Alpha')).toContainText('Blacklisted');
  await expect(card('Alpha')).toHaveClass(/dimmed/);
});

test('Every change can be undone', async () => {
  for (const label of ['watched', 'on watchlist'] as const) {
    await mark('Alpha', label).click();
    await pressed('Alpha', label);
    await undo();
    await pressed('Alpha', label, false);
  }
  await mark('Alpha', 'on blacklist').click();
  await shows(running.window, 'Beta', 'Gamma');
  await undo();
  await pressed('Alpha', 'on blacklist', false);
  await openDetails('Alpha');
  await details().getByRole('button', { name: '3 out of 5' }).click();
  await undo();
  await expect(card('Alpha')).not.toContainText('You:');
  await pressed('Alpha', 'watched', false);

  await mark('Alpha', 'on watchlist').click();
  await mark('Beta', 'on watchlist').click();
  await expect(change()).toContainText('Beta');
  const button = change().getByRole('button', { name: 'Undo' });
  await button.focus();
  await running.window.keyboard.press('Enter');
  await pressed('Beta', 'on watchlist', false);
  await pressed('Alpha', 'on watchlist');
});

test('The message goes away, but not while the mouse is on it', async () => {
  await running.window.clock.install();
  await mark('Alpha', 'watched').click();
  await expect(change()).toContainText('Alpha');
  await change().hover();
  await running.window.clock.runFor(20_000);
  await expect(change()).toContainText('Alpha');
  await running.window.mouse.move(5, 5);
  await running.window.clock.runFor(7_500);
  await expect(change()).toBeEmpty();
});

test('P-3: a title that left Apple TV stays in my lists', async () => {
  const service = await startStandIn();
  const items = [
    { service: 'MovieFinder-StreamingAvailability', account: 'bela', key: KEYS.catalogue },
    { service: 'MovieFinder-MDBList', account: 'bela', key: KEYS.scores },
  ];
  writeFileSync(join(userData, 'keychain.json'), JSON.stringify({ items, calls: [] }));
  await mark('Alpha', 'on watchlist').click();
  await pressed('Alpha', 'on watchlist');
  await running.app.close();
  service.change('removed', { id: '1', name: 'Alpha', kind: 'series', year: 1970, options: [], tmdbId: 1 });
  running = await launchApp({ userData, env: standInEnv(service, userData) });
  await running.window.getByRole('button', { name: 'Refresh movie data' }).click();
  await shows(running.window, 'Beta', 'Gamma');
  await openView('Watchlist');
  await expect(card('Alpha')).toContainText('No longer on Apple TV');
  await service.close();
});

test('P-16: a crash loses nothing', async () => {
  await mark('Alpha', 'on watchlist').click();
  await pressed('Alpha', 'on watchlist');
  const child = running.app.process();
  const ended = new Promise((done) => child.once('exit', done));
  child.kill('SIGKILL');
  await ended;
  running = await launchApp({ userData });
  await pressed('Alpha', 'on watchlist');
});

test('DATA-4: links to IMDb and Rotten Tomatoes', async () => {
  await running.app.evaluate(({ shell }) => {
    process.env.OPENED = '';
    shell.openExternal = async (address) => void (process.env.OPENED += `${address} `);
  });
  await openDetails('Alpha');
  await details().getByRole('button', { name: 'Find on IMDb' }).click();
  await details().getByRole('button', { name: 'Find on Rotten Tomatoes' }).click();
  await expect
    .poll(() => running.app.evaluate(() => process.env.OPENED))
    .toBe('https://www.imdb.com/title/tt1/ https://www.rottentomatoes.com/search?search=Alpha ');
  expect(running.app.windows()).toHaveLength(1);
});

test('Details show description, five scores and my rating', async () => {
  await openDetails('Alpha');
  await expect(details()).toContainText('An invented story.');
  await expect(details().locator('.score-bar')).toHaveText(['IMDb9.0', 'Tomatometer81%', 'PopcornmeterNone yet', 'TMDB7.7', 'MetacriticNone yet']);
  await expect(details()).toContainText('83Combined score out of 100');
  await expect(details()).toContainText('Rating a title also marks it as watched.');
  await expect(details().getByRole('button', { name: 'Close' })).toBeFocused();
  await running.window.keyboard.press('Escape');
  await expect(details()).toBeHidden();
  await expect(card('Alpha').getByRole('button', { name: /Show details/ })).toBeFocused();
});

test('Blacklisting with the keyboard goes on at the next title, and Undo comes back', async () => {
  const describe = () => running.window.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
  await mark('Alpha', 'on blacklist').focus();
  await running.window.keyboard.press('Enter');
  await expect.poll(describe).toMatch(/^Beta,.*Show details$/);
  await change().getByRole('button', { name: 'Undo' }).focus();
  await running.window.keyboard.press('Enter');
  await expect.poll(describe).toMatch(/^Alpha,.*Show details$/);
});

test('MDBList is credited in the details too', async () => {
  await expect(running.window.getByRole('button', { name: 'Data via MDBList' })).toBeVisible();
  await openDetails('Alpha');
  await expect(details().getByRole('button', { name: 'Data via MDBList' })).toBeVisible();
});
