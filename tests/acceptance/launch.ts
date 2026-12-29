import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron, type ElectronApplication, type Page } from '@playwright/test';
import { openStore } from '../../src/store/database.ts';
import type { SyncState } from '../../src/domain/services.ts';
import type { Title } from '../../src/domain/title.ts';
import type { StandIn } from '../stand-in/server.ts';

export const APP_ROOT = resolve(import.meta.dirname, '../..');

export interface Launched {
  app: ElectronApplication;
  window: Page;
  userData: string;
}

export const newUserData = () => mkdtempSync(join(tmpdir(), 'moviefinder-'));

/** Chromium's own sandbox does not work as root on Linux. On a Mac it stays on. */
export const extraArgs = process.platform === 'linux' ? ['--no-sandbox'] : [];

export function appEnv(userData: string, env: Record<string, string> = {}): Record<string, string> {
  return { ...(process.env as Record<string, string>), MOVIEFINDER_USER_DATA: userData, ...env };
}

/** Makes the app start with a finished download of invented titles, instead of the setup. */
export function fillStore(userData: string, count = 3, state: Partial<SyncState> = {}, fetchedAt = new Date()): void {
  const store = openStore(join(userData, 'moviefinder.db'), () => fetchedAt);
  const titles = Array.from({ length: count }, (_, i): Title => ({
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
  }));
  store.savePage(titles, {});
  store.publish('add', { markNew: false, state: { country: 'nl', lastRefresh: new Date().toISOString(), ...state } });
  store.saveScores(titles.map(({ kind, tmdbId }) => ({ kind, tmdbId: tmdbId ?? 0, scores: { imdb: 70 }, styles: [], rottenTomatoes: null })));
  store.close();
}

/** Points the app to the stand-in services and an invented Keychain. */
export function standInEnv(service: StandIn, userData: string): Record<string, string> {
  return {
    MOVIEFINDER_CATALOGUE_URL: service.catalogueUrl,
    MOVIEFINDER_SCORES_URL: service.scoresUrl,
    MOVIEFINDER_SECURITY_TOOL: resolve(APP_ROOT, 'tests/stand-in/security.mjs'),
    STAND_IN_KEYCHAIN: join(userData, 'keychain.json'),
  };
}

interface LaunchOptions {
  userData?: string;
  env?: Record<string, string>;
  /** Starts without data, so that the setup appears. */
  fresh?: boolean;
}

/** Starts the test build with its own data folder. Run `npm run build:test` first. */
export async function launchApp(opts: LaunchOptions = {}): Promise<Launched> {
  const userData = opts.userData ?? newUserData();
  if (!opts.fresh && !opts.userData) fillStore(userData);
  const app = await _electron.launch({ args: [...extraArgs, APP_ROOT], env: appEnv(userData, opts.env) });
  const window = await app.firstWindow();
  await window.getByRole('main').waitFor();
  return { app, window, userData };
}
