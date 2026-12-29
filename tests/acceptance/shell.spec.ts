import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { VIEWS } from '../../src/domain/views.ts';
import type { MovieFinderBridge } from '../../src/bridge/contract.ts';
import { APP_ROOT, appEnv, extraArgs, launchApp, type Launched } from './launch.ts';

declare const window: Window & { movieFinder: MovieFinderBridge };

let running: Launched;
test.beforeEach(async () => {
  running = await launchApp();
});
test.afterEach(async () => {
  await running.app.close().catch(() => undefined);
});

test('RUN-4: the user can open each view', async () => {
  for (const view of VIEWS) {
    const button = running.window.getByRole('button', { name: view.label, exact: true });
    await button.click();
    await expect(running.window.getByRole('heading', { level: 1, name: view.heading })).toBeVisible();
    await expect(running.window.getByText(view.emptyText)).toBeVisible();
    await expect(button).toHaveAttribute('aria-current', 'page');
    await expect(running.window.locator('[aria-current="page"]')).toHaveCount(1);
  }
});

test('RUN-4: the navigation works with the keyboard', async () => {
  const page = running.window;
  const target = page.getByRole('button', { name: 'Watchlist', exact: true });
  for (let i = 0; i < 10 && !(await target.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Your watchlist' })).toBeVisible();
});

test('RUN-4: a small window stays usable', async () => {
  await running.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(800, 600));
  await expect.poll(() => running.window.evaluate(() => innerWidth)).toBe(800);
  for (const view of VIEWS) {
    await expect(running.window.getByRole('button', { name: view.label, exact: true })).toBeInViewport({ ratio: 1 });
  }
  expect(await running.window.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800);
});

test('RUN-6: the app uses Charcoal and Roboto', async () => {
  await running.window.context().setOffline(true);
  const look = await running.window.evaluate(async () => {
    const loaded = await document.fonts.load('16px Roboto');
    const style = getComputedStyle(document.body);
    return { background: style.backgroundColor, font: style.fontFamily, loaded: loaded.length };
  });
  expect(look.background).toBe('rgb(24, 24, 24)');
  expect(look.font).toMatch(/^"?Roboto/);
  expect(look.loaded).toBeGreaterThan(0);
});

test('RUN-1: a second start brings the first window to the front', async () => {
  // The virtual screen on Linux has no window manager and cannot minimize, so the window is hidden there.
  const canMinimize = process.platform === 'darwin';
  const isAway = () =>
    running.app.evaluate(({ BrowserWindow }) => {
      const first = BrowserWindow.getAllWindows()[0];
      return !first || first.isMinimized() || !first.isVisible();
    });
  await running.app.evaluate(({ BrowserWindow }, minimize) => {
    const first = BrowserWindow.getAllWindows()[0];
    if (minimize) first?.minimize();
    else first?.hide();
  }, canMinimize);
  await expect.poll(isAway).toBe(true);

  const electron = createRequire(import.meta.url)('electron') as unknown as string;
  const second = spawn(electron, [...extraArgs, APP_ROOT], { env: appEnv(running.userData), stdio: 'ignore' });
  const code = await new Promise((done) => second.once('exit', done));

  expect(code).toBe(0);
  await expect.poll(isAway).toBe(false);
  expect(await running.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
});

test('RUN-1: closing the window ends the app', async () => {
  const child = running.app.process();
  const ended = new Promise((done) => child.once('exit', () => done('ended')));
  await running.app.evaluate(({ BrowserWindow }) => {
    setTimeout(() => BrowserWindow.getAllWindows()[0]?.close(), 0);
  });
  const late = new Promise((done) => setTimeout(() => done('still running'), 5000));
  expect(await Promise.race([ended, late])).toBe('ended');
});

test('Security: the window cannot leave the app', async () => {
  const before = running.window.url();
  await running.window.evaluate(() => {
    globalThis.open('https://example.com');
    location.href = 'https://example.com';
  });
  await running.window.waitForTimeout(500);
  expect(running.window.url()).toBe(before);
  expect(running.app.windows()).toHaveLength(1);
});

test('Security: the window has no access to Node', async () => {
  const types = await running.window.evaluate('[typeof require, typeof process, typeof module]');
  expect(types).toEqual(['undefined', 'undefined', 'undefined']);
});

test('Security: a bad message is refused', async () => {
  const answers = await running.window.evaluate(async () => [
    await window.movieFinder.invoke('nope', {}),
    await window.movieFinder.invoke(42 as unknown as string, {}),
  ]);
  expect(answers[0]).toEqual({ ok: false, error: 'Unknown command: nope' });
  expect(answers[1]).toMatchObject({ ok: false });
  await running.window.getByRole('button', { name: 'Watched', exact: true }).click();
  await expect(running.window.getByRole('heading', { name: 'What you have watched' })).toBeVisible();
});
