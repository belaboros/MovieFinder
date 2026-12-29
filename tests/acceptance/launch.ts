import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron, type ElectronApplication, type Page } from '@playwright/test';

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

/** Starts the test build with its own data folder. Run `npm run build:test` first. */
export async function launchApp(opts: { userData?: string; env?: Record<string, string> } = {}): Promise<Launched> {
  const userData = opts.userData ?? newUserData();
  const app = await _electron.launch({ args: [...extraArgs, APP_ROOT], env: appEnv(userData, opts.env) });
  const window = await app.firstWindow();
  await window.getByRole('navigation').waitFor();
  return { app, window, userData };
}
