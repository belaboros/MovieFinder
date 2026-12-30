import { expect, test, type Page } from '@playwright/test';
import { startStandIn, type StandIn } from '../stand-in/server.ts';
import { fillStore, fillWith, launchApp, newUserData, pressAtRest, scrollWith, standInEnv, type Launched } from './launch.ts';

let running: Launched;
let service: StandIn;
let userData: string;
test.beforeEach(async () => {
  service = await startStandIn();
  userData = newUserData();
});
test.afterEach(async () => {
  await running.app.close();
  await service.close();
});

/** One title for each thing that a filter can ask for. */
const FILMS = [
  { name: 'Amélie', year: 2001, genres: ['Romance', 'Comedy'], styles: ['feel-good' as const], scores: { imdb: 83, tomatometer: 89 } },
  { name: 'Blue Harbour', year: 1995, genres: ['Crime', 'Drama'], scores: { imdb: 60 } },
  { name: 'Cold Orbit', year: 2020, genres: ['Science Fiction'], styles: ['space' as const, 'dystopian' as const], scores: { imdb: 90 } },
  { name: 'Distant Laughs', year: 2020, genres: ['Comedy'], styles: ['space' as const], scores: {} },
  { name: 'Echo Street', year: null, genres: ['Drama'], scores: { metacritic: 75 } },
].map((film, i) => ({ kind: i === 1 ? ('series' as const) : ('movie' as const), ...film }));

async function start(known = FILMS as Parameters<typeof fillWith>[1]): Promise<Page> {
  fillWith(userData, known);
  running = await launchApp({ userData, env: standInEnv(service, userData) });
  return running.window;
}
const names = (window: Page) => window.getByRole('article').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')));
const shows = (window: Page, ...expected: string[]) => expect.poll(() => names(window)).toEqual(expected);
const total = (window: Page) => window.getByRole('status', { name: 'Number of titles' });
const chip = (window: Page, group: string, name: string) => window.getByRole('group', { name: group }).getByRole('button', { name, exact: true });
const ALL = ['Cold Orbit', 'Amélie', 'Echo Street', 'Blue Harbour', 'Distant Laughs'];

test('BROWSE-1: filters change the list at once', async () => {
  const window = await start();
  await shows(window, ...ALL);
  await expect(total(window)).toHaveText('5 titles');
  await chip(window, 'Movies or series', 'Series').click();
  await shows(window, 'Blue Harbour');
  await chip(window, 'Movies or series', 'Movies').click();
  await expect(total(window)).toHaveText('4 of 5 titles');
  await chip(window, 'Genre', 'Comedy').click();
  await shows(window, 'Amélie', 'Distant Laughs');
  await window.getByLabel('Search titles').fill('laugh');
  await shows(window, 'Distant Laughs');
  await window.getByRole('button', { name: 'Clear filters' }).click();
  await shows(window, ...ALL);
  await expect(window.getByLabel('Search titles')).toHaveValue('');
  await window.getByRole('checkbox', { name: 'Match my preferences' }).check();
  await shows(window, 'Cold Orbit', 'Amélie', 'Echo Street', 'Distant Laughs');
});

test('BROWSE-2: movies or series, genre and style', async () => {
  const window = await start();
  await chip(window, 'Genre', 'Sci-fi').click();
  await chip(window, 'Genre', 'Comedy').click();
  await shows(window, 'Cold Orbit', 'Amélie', 'Distant Laughs');
  await chip(window, 'Style', 'Space').click();
  await shows(window, 'Cold Orbit', 'Distant Laughs');
  await expect(chip(window, 'Style', 'Space')).toHaveAttribute('aria-pressed', 'true');
});

test('BROWSE-3: sort by combined score', async () => {
  const window = await start();
  await shows(window, ...ALL);
  await window.getByRole('button', { name: 'Highest first' }).click();
  await shows(window, 'Blue Harbour', 'Echo Street', 'Amélie', 'Cold Orbit', 'Distant Laughs');
  await expect(window.getByRole('article', { name: 'Amélie' }).getByRole('button', { name: /combined score 86/ })).toBeVisible();
});

test('BROWSE-4: filter and sort by year', async () => {
  const window = await start();
  const from = window.getByRole('combobox', { name: 'From year' });
  await expect(from.getByRole('option')).toHaveText(['Any', '2020', '2001', '1995']);
  await window.getByLabel('Sort by').selectOption('Year');
  await shows(window, 'Cold Orbit', 'Distant Laughs', 'Amélie', 'Blue Harbour', 'Echo Street');
  await window.getByRole('button', { name: 'Newest first' }).click();
  await from.selectOption('2001');
  await shows(window, 'Amélie', 'Cold Orbit', 'Distant Laughs');
  await window.getByLabel('To year').selectOption('2001');
  await shows(window, 'Amélie');
});

test('BROWSE-5: hide titles to rent or buy', async () => {
  const window = await start();
  await window.getByRole('checkbox', { name: 'Hide rent or buy' }).check();
  await shows(window, 'Cold Orbit', 'Amélie', 'Echo Street');
  await window.getByRole('checkbox', { name: 'Hide rent or buy' }).uncheck();
  await expect(total(window)).toHaveText('5 titles');
});

test('Search finds a title without its accents', async () => {
  const window = await start();
  await window.getByLabel('Search titles').fill(' amelie ');
  await shows(window, 'Amélie');
});

test('Nothing matches', async () => {
  const window = await start();
  await window.getByLabel('Search titles').fill('nothing like this');
  await expect(window.getByRole('heading', { name: 'No titles match' })).toBeVisible();
  await window.locator('.empty').getByRole('button', { name: 'Clear filters' }).click();
  await shows(window, ...ALL);
});

const pictures = (window: Page) =>
  window.locator('.card img').evaluateAll((all) => all.map((one) => ({ src: (one as HTMLImageElement).src, there: (one as HTMLImageElement).naturalWidth > 0 })));

test('Posters load from the Mac', async () => {
  const window = await start([{ poster: `${service.catalogueUrl}/posters/1.png` }, { poster: null }]);
  await expect.poll(() => pictures(window)).toEqual([{ src: 'app://moviefinder/posters/1', there: true }]);
  await expect(window.locator('.card .poster-name')).toHaveText('Saved title 00002');
  await running.app.close();
  await service.close();
  running = await launchApp({ userData, env: standInEnv(service, userData) });
  await expect.poll(() => pictures(running.window)).toEqual([{ src: 'app://moviefinder/posters/1', there: true }]);
});

test('Security: the window loads no outside picture', async () => {
  const window = await start([{ poster: `${service.catalogueUrl}/posters/1.png` }]);
  await expect.poll(() => pictures(window)).toHaveLength(1);
  const blocked = await window.evaluate(
    (address) =>
      new Promise((done) => {
        document.addEventListener('securitypolicyviolation', (event) => done(event.effectiveDirective));
        const image = new Image();
        image.src = address;
        document.body.append(image);
      }),
    `${service.catalogueUrl}/posters/2.png`,
  );
  expect(blocked).toBe('img-src');
  expect(service.requests.map(({ path }) => path)).toEqual(['/posters/1.png']);
  const list = await window.evaluate(() => globalThis.window.movieFinder.invoke('list_titles', {}));
  expect(JSON.stringify(list)).not.toContain(service.catalogueUrl);
});

test('RUN-3: quick scrolling skips posters', async () => {
  const window = await start(Array.from({ length: 5000 }, (_, i) => ({ poster: `${service.catalogueUrl}/posters/${i + 1}.png` })));
  await window.getByLabel('Sort by').selectOption('Title');
  await window.evaluate(async () => {
    const main = document.querySelector('main')!;
    for (let i = 1; i <= 20; i++) {
      main.scrollTop = (main.scrollHeight * i) / 20;
      await new Promise((done) => setTimeout(done, 16));
    }
  });
  await expect(window.locator('img[src$="/5000"]')).toBeAttached();
  expect(service.requests.length).toBeLessThan(100);
});

test('Posters that have left the view are not downloaded', async () => {
  const release = service.hold('/posters/', () => true);
  const window = await start(Array.from({ length: 3000 }, (_, i) => ({ poster: `${service.catalogueUrl}/posters/${i + 1}.png` })));
  for (const part of [0.2, 0.4, 0.6, 0.8, 1]) {
    await window.evaluate((at) => document.querySelector('main')!.scrollTo(0, document.querySelector('main')!.scrollHeight * at), part);
    await window.waitForTimeout(250); // Longer than the wait before a poster is asked for.
  }
  release();
  const drawn = window.locator('.card img');
  await expect.poll(async () => (await pictures(window)).every(({ there }) => there)).toBe(true);
  expect(service.requests.length).toBeLessThanOrEqual((await drawn.count()) + 6);
});

test('The opened title stays in view, and gets the focus back', async () => {
  const window = await start(Array.from({ length: 1000 }, () => ({})));
  await running.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1360, 900));
  await window.getByLabel('Sort by').selectOption('Title');
  await window.evaluate(() => document.querySelector('main')!.scrollTo(0, 20_000));
  const id = await window.evaluate(async () => {
    await new Promise((done) => setTimeout(done, 200));
    const seen = [...document.querySelectorAll('.card-poster')].filter((one) => one.getBoundingClientRect().top > 100);
    return seen[0]!.id;
  });
  const card = window.locator(`#${id}`);
  const top = (await card.boundingBox())!.y;
  // A click by Playwright would first scroll the whole card into view.
  await card.evaluate((button: HTMLElement) => button.click());
  await expect(window.getByRole('complementary', { name: 'Title details' })).toBeVisible();
  await expect.poll(async () => Math.abs(((await card.boundingBox())?.y ?? 1e6) - top)).toBeLessThan(3);
  await window.keyboard.press('Escape');
  await expect(card).toBeFocused();
  await expect.poll(async () => Math.abs(((await card.boundingBox())?.y ?? 1e6) - top)).toBeLessThan(3);
});

test('RUN-4: the keyboard scrolls to the end and back', async () => {
  const window = await start(Array.from({ length: 1000 }, () => ({})));
  const first = window.getByRole('article', { name: 'Saved title 00001' });
  const last = window.getByRole('article', { name: 'Saved title 01000' });
  await scrollWith(window, 'End'); // Nothing was clicked yet.
  await expect(last).toBeInViewport();
  await scrollWith(window, 'Home');
  await expect(first).toBeInViewport();
  await pressAtRest(first.getByRole('button', { name: /Show details/ }), 'End');
  await expect(last).toBeInViewport();
  await expect(first.getByRole('button', { name: /Show details/ })).toBeFocused();
  await scrollWith(window, 'Home');
  await expect(first).toBeInViewport();
});

test('RUN-4: works with the keyboard and at 800 × 600', async () => {
  const window = await start();
  await running.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(800, 600));
  await expect.poll(() => window.evaluate(() => innerWidth)).toBe(800);
  const tabTo = async (name: string | RegExp) => {
    const target = window.getByRole('button', { name }).first();
    for (let i = 0; i < 90 && !(await target.evaluate((el) => el === document.activeElement)); i++) await window.keyboard.press('Tab');
    await expect(target).toBeFocused();
    await expect(target).toBeInViewport({ ratio: 0.5 });
  };
  await tabTo('Comedy');
  await window.keyboard.press('Space');
  await shows(window, 'Amélie', 'Distant Laughs');
  await tabTo(/^Distant Laughs.*Show details/);
  await tabTo('Distant Laughs on watchlist');
  await window.keyboard.press('Enter');
  await expect(window.getByRole('status', { name: 'Last change' })).toContainText('Distant Laughs added to your watchlist');
  const cutOff = await window.evaluate(() =>
    [...document.querySelectorAll('.main, .side, .browse, .grid, .card, .card-poster')]
      .filter((part) => part.scrollWidth > part.clientWidth || part.getBoundingClientRect().right > innerWidth)
      .map((part) => part.className),
  );
  expect(cutOff).toEqual([]);
});

test('Cards of one row do not overlap the next one', async () => {
  fillStore(userData, 40);
  running = await launchApp({ userData });
  const window = running.window;
  for (const width of [700, 1000, 1360]) {
    await running.app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setContentSize(size, 900), width);
    await expect.poll(() => window.evaluate(() => innerWidth)).toBe(width);
    await expect
      .poll(() =>
        window.evaluate(() => {
          const rows = [...document.querySelectorAll('.grid-row')].map((row) => row.getBoundingClientRect()).sort((a, b) => a.top - b.top);
          return rows.slice(1).map((row, i) => Math.round(row.top - rows[i]!.bottom)).every((gap) => gap >= 10 && gap <= 30);
        }),
      )
      .toBe(true);
  }
});
