import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { KEYS, startStandIn } from '../stand-in/server.ts';
import { fillStore, launchApp, newUserData, standInEnv } from './launch.ts';

/** The virtual screen on Linux says nothing about a Mac. There, only the behaviour counts. */
const isMac = process.platform === 'darwin';
const LIMIT = isMac ? 100 : 1000;
const START_LIMIT = isMac ? 3000 : 15_000;

/** Each action undoes the one before, so that the cards change every time. */
const ACTIONS = {
  filter: [{ button: 'Series' }, { button: 'All' }],
  'sort order': [{ button: 'A to Z' }, { button: 'Z to A' }],
  search: [{ search: '777' }, { search: '' }],
};
type Action = { button: string } | { search: string };

/** Milliseconds from the event until the changed cards are on the screen. */
const measure = (window: Page, action: Action) =>
  window.evaluate(async (wanted) => {
    const names = () => [...document.querySelectorAll('.card-name')].map((one) => one.textContent).join();
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const button = [...document.querySelectorAll('button')].find((one) => 'button' in wanted && one.textContent === wanted.button);
    const field = document.querySelector<HTMLInputElement>('input[type=search]')!;
    const before = names();
    const start = performance.now();
    if ('search' in wanted) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, wanted.search);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    } else button!.click();
    while (names() === before) {
      if (performance.now() - start > 5000) throw new Error('The cards did not change');
      await frame();
    }
    await frame();
    return performance.now() - start;
  }, action);

/** The middle of six rounds, so that one hiccup of the machine does not decide. */
async function measureAll(window: Page, when: string): Promise<void> {
  for (const [name, pair] of Object.entries(ACTIONS)) {
    const times: number[] = [];
    for (let round = 0; round < 6; round++) times.push(await measure(window, pair[round % 2]!));
    const middle = times.sort((a, b) => a - b)[2]!;
    console.log(`${name}, ${when}: ${times.map(Math.round).join(', ')} ms`);
    expect(middle, `${name}, ${when}`).toBeLessThan(LIMIT);
  }
}

test('RUN-3: fast with 11,000 titles, also during a refresh', async () => {
  const service = await startStandIn();
  const userData = newUserData();
  fillStore(userData, 11_000);
  const items = [
    { service: 'MovieFinder-StreamingAvailability', account: 'bela', key: KEYS.catalogue },
    { service: 'MovieFinder-MDBList', account: 'bela', key: KEYS.scores },
  ];
  writeFileSync(join(userData, 'keychain.json'), JSON.stringify({ items, calls: [] }));
  const started = Date.now();
  const running = await launchApp({ userData, env: standInEnv(service, userData) });
  const window = running.window;
  await window.getByRole('article').first().waitFor();
  const startTime = Date.now() - started;
  console.log(`start: ${startTime} ms`);
  expect(startTime).toBeLessThan(START_LIMIT);
  await expect(window.getByRole('status', { name: 'Number of titles' })).toHaveText('11,000 titles');
  expect(await window.getByRole('article').count()).toBeLessThan(150);

  await window.getByLabel('Sort by').selectOption('Title');
  await measureAll(window, 'at rest');
  for (let i = 1; i <= 300; i++) {
    service.change('new', { id: `n${i}`, name: `Added ${i}`, kind: 'movie', year: 2026, options: ['rent'], tmdbId: 20_000 + i });
  }
  const release = service.hold('/changes', (request) => request.query.change_type === 'removed');
  await window.getByRole('button', { name: 'Refresh movie data' }).click();
  await expect(window.getByText('You can keep browsing.')).toBeVisible();
  await measureAll(window, 'during a refresh');
  release();
  await expect(window.getByRole('status', { name: 'Number of titles' })).toHaveText('11,300 titles'); // The list follows the message.

  await window.evaluate(() => document.querySelector('main')!.scrollTo(0, 1e9));
  await expect(window.getByRole('article').last()).toBeInViewport({ ratio: 0.9 });
  expect(await window.getByRole('article').count()).toBeLessThan(150);
  await running.app.close();
  await service.close();
});
