import { join, resolve } from 'node:path';
import { _electron, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { openStore } from '../../src/store/database.ts';
import type { SyncState } from '../../src/domain/services.ts';
import type { Title, TitleScores } from '../../src/domain/title.ts';
import type { StandIn } from '../stand-in/server.ts';
import { temporaryFolder } from '../support/temp-folder.ts';

export const APP_ROOT = resolve(import.meta.dirname, '../..');

export interface Launched {
  app: ElectronApplication;
  window: Page;
  userData: string;
}

export const newUserData = temporaryFolder;

/** Chromium's own sandbox does not work as root on Linux. On a Mac it stays on. */
export const extraArgs = process.platform === 'linux' ? ['--no-sandbox'] : [];

export function appEnv(userData: string, env: Record<string, string> = {}): Record<string, string> {
  return { ...(process.env as Record<string, string>), MOVIEFINDER_USER_DATA: userData, ...env };
}

type Known = Partial<Title> & Partial<Pick<TitleScores, 'scores' | 'styles'>>;

const inventTitle = (i: number): Title => ({
  id: String(i + 1),
  kind: i % 3 ? 'movie' : 'series',
  imdbId: `tt${i + 1}`,
  tmdbId: i + 1,
  name: `Saved title ${String(i + 1).padStart(5, '0')}`,
  year: 1970 + (i % 57),
  overview: 'An invented story. '.repeat(20),
  genres: ['Drama'],
  poster: null,
  offer: i % 2 ? 'store' : 'included',
});

/** Makes the app start with a finished download of these titles. What is left out is invented. */
export function fillWith(userData: string, known: Known[], state: Partial<SyncState> = {}, fetchedAt = new Date()): void {
  const store = openStore(join(userData, 'moviefinder.db'), () => fetchedAt);
  const titles = known.map((given, i) => {
    const title = { ...inventTitle(i), ...given };
    delete title.scores;
    delete title.styles;
    return title;
  });
  store.savePage(titles, {});
  store.publish('add', { markNew: false, state: { country: 'nl', listCountry: 'nl', lastRefresh: new Date().toISOString(), ...state } });
  store.saveScores(
    titles.map(({ kind, tmdbId }, i) => {
      const { scores = { imdb: 70 }, styles = [] } = known[i] ?? {};
      return { kind, tmdbId: tmdbId ?? 0, scores, styles, rottenTomatoes: null };
    }),
  );
  store.close();
}

/** The same with invented titles only. */
export const fillStore = (userData: string, count = 3, state: Partial<SyncState> = {}, fetchedAt = new Date()): void =>
  fillWith(userData, Array.from({ length: count }, () => ({})), state, fetchedAt);

/** Points the app to the stand-in services and an invented Keychain. */
export function standInEnv(service: StandIn, userData: string): Record<string, string> {
  return {
    MOVIEFINDER_CATALOGUE_URL: service.catalogueUrl,
    MOVIEFINDER_SCORES_URL: service.scoresUrl,
    MOVIEFINDER_POSTER_ORIGIN: service.catalogueUrl,
    MOVIEFINDER_SECURITY_TOOL: resolve(APP_ROOT, 'tests/stand-in/security.mjs'),
    STAND_IN_KEYCHAIN: join(userData, 'keychain.json'),
  };
}

interface LaunchOptions {
  userData?: string;
  env?: Record<string, string>;
  /** Starts without data, so that the setup appears. */
  fresh?: boolean;
  /** Keeps the question at the start. Without it, the test answers "Not now". */
  keepQuestion?: boolean;
}

/** The question whether to refresh. It comes right after the list, or not at all. */
async function answerQuestion(window: Page): Promise<void> {
  await window.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const question = window.getByRole('alertdialog').filter({ hasText: 'Refresh the movie data?' });
  if (!(await question.isVisible())) return;
  await question.getByRole('button').last().click();
  // The list gets the keyboard back in the next frame. A key that is pressed in that same frame would not scroll.
  await question.waitFor({ state: 'hidden' });
  await window.waitForFunction(() => document.activeElement?.tagName === 'MAIN');
  await untilAtRest(window);
}

/** Starts the test build with its own data folder. Run `npm run build:test` first. */
export async function launchApp(opts: LaunchOptions = {}): Promise<Launched> {
  const userData = opts.userData ?? newUserData();
  if (!opts.fresh && !opts.userData) fillStore(userData);
  const app = await _electron.launch({ args: [...extraArgs, APP_ROOT], env: appEnv(userData, opts.env) });
  const window = await app.firstWindow();
  await window.getByRole('main').waitFor({ timeout: 10_000, state: 'attached' });
  if (!opts.keepQuestion) await answerQuestion(window);
  return { app, window, userData };
}

/** Until the page has not scrolled for five frames. */
const untilAtRest = (window: Page) =>
  window.evaluate(async () => {
    const main = document.querySelector('main');
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    for (let still = 0, last = -1; still < 5; await frame()) {
      still = main?.scrollTop === last ? still + 1 : 0;
      last = main?.scrollTop ?? last;
    }
  });

/**
 * Presses a key that scrolls, once the page rests. Chromium drops the scrolling of a key that is pressed before an earlier
 * scrolling has been drawn. No person is that fast.
 */
export async function scrollWith(window: Page, key: string): Promise<void> {
  await untilAtRest(window);
  await window.keyboard.press(key);
}

/** The same, starting at an element. The focus itself also scrolls, to bring the element into view. */
export async function pressAtRest(target: Locator, key: string): Promise<void> {
  await target.focus();
  await untilAtRest(target.page());
  await target.press(key);
}
