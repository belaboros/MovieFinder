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

/** Empty until slice 3. Browse and Preferences have content. */
const LISTS = ['watchlist', 'watched', 'blacklist'];

test('RUN-4: the user can open each view', async () => {
  for (const view of VIEWS) {
    const button = running.window.getByRole('button', { name: view.label, exact: true });
    await button.click();
    await expect(running.window.getByRole('heading', { level: 1, name: view.heading })).toBeVisible();
    if (LISTS.includes(view.id)) await expect(running.window.getByText(view.emptyText)).toBeVisible();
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
    const button = running.window.getByRole('button', { name: view.label, exact: true });
    await expect(button).toBeInViewport({ ratio: 1 });
    await button.click();
    await expect(running.window.getByRole('heading', { level: 1, name: view.heading })).toBeInViewport({ ratio: 1 });
    const cutOff = await running.window.evaluate(() =>
      ['.app', '.side', '.main'].filter((name) => {
        const part = document.querySelector(name);
        return !part || part.scrollWidth > part.clientWidth || part.getBoundingClientRect().right > innerWidth;
      }),
    );
    expect(cutOff, view.label).toEqual([]);
  }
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

const isAway = () =>
  running.app.evaluate(({ BrowserWindow }) => {
    const first = BrowserWindow.getAllWindows()[0];
    return !first || first.isMinimized() || !first.isVisible();
  });

/** Minimizes the window. The virtual screen on Linux has no window manager for that, so it is hidden there. */
async function putAway(): Promise<void> {
  await running.app.evaluate(({ BrowserWindow }, minimize) => {
    const first = BrowserWindow.getAllWindows()[0];
    if (minimize) first?.minimize();
    else first?.hide();
  }, process.platform === 'darwin');
  await expect.poll(isAway).toBe(true);
}

test('RUN-1: the Dock icon brings a minimized window back', async () => {
  await putAway();
  // macOS sends "activate" for a click on the Dock icon, and when the running app is opened again.
  await running.app.evaluate(({ app }) => app.emit('activate'));
  await expect.poll(isAway).toBe(false);
});

test('RUN-1: a second start brings the first window to the front', async () => {
  await putAway();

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

test('Security: the window is sandboxed and isolated', async () => {
  const settings = await running.app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0]?.webContents as unknown as {
      getLastWebPreferences(): Electron.WebPreferences;
    };
    const { sandbox, contextIsolation, nodeIntegration, webSecurity } = contents.getLastWebPreferences();
    return { sandbox, contextIsolation, nodeIntegration, webSecurity };
  });
  expect(settings).toEqual({ sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true });
});

test('Security: the content policy blocks connections and inline scripts', async () => {
  const blocked = await running.window.evaluate(async () => {
    const found: string[] = [];
    document.addEventListener('securitypolicyviolation', (event) => found.push(event.effectiveDirective));
    await fetch('https://example.com').catch(() => undefined);
    const script = document.createElement('script');
    script.textContent = 'document.title = "changed"';
    document.body.append(script);
    await new Promise((done) => setTimeout(done, 100));
    return { found, title: document.title };
  });
  expect(blocked.title).toBe('MovieFinder');
  expect(blocked.found).toEqual(expect.arrayContaining(['connect-src', 'script-src-elem']));
});

test('Security: the menu offers no developer tools', async () => {
  const roles = await running.app.evaluate(({ Menu }) => {
    const all = (menu: Electron.Menu | null | undefined): string[] =>
      (menu?.items ?? []).flatMap((item) => [String(item.role).toLowerCase(), ...all(item.submenu)]);
    return all(Menu.getApplicationMenu());
  });
  expect(roles).toEqual(expect.arrayContaining(['copy', 'paste', 'minimize']));
  for (const role of ['toggledevtools', 'reload', 'forcereload']) expect(roles).not.toContain(role);
});

test('Security: the window has no access to Node', async () => {
  const types = await running.window.evaluate('[typeof require, typeof process, typeof module]');
  expect(types).toEqual(['undefined', 'undefined', 'undefined']);
});

test('Security: a bad message is refused', async () => {
  const answers = await running.window.evaluate(async () => [
    await window.movieFinder.invoke('nope', {}),
    await window.movieFinder.invoke(['get_app_info'] as unknown as string, {}),
    await window.movieFinder.invoke({ toString: 1 } as unknown as string, {}),
  ]);
  expect(answers[0]).toEqual({ ok: false, error: 'Unknown command: nope' });
  expect(answers[1]).toEqual({ ok: false, error: 'The command name must be text' });
  expect(answers[2]).toEqual(answers[1]);
  await running.window.getByRole('button', { name: 'Watched', exact: true }).click();
  await expect(running.window.getByRole('heading', { name: 'What you have watched' })).toBeVisible();
});
