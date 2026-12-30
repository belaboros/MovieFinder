import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { request } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { expect, test } from '@playwright/test';
import { APP_ROOT, launchApp, type Launched } from './launch.ts';
import { temporaryFolder } from '../support/temp-folder.ts';

const TOKEN = 'token-for-tests-only';
let running: Launched;
let url: string;
let client: Client | undefined;

/** The app starts the test server before its window, and keeps the address in its own environment. */
async function findUrl(app: Launched['app']): Promise<string> {
  const found = await app.evaluate(() => process.env.MOVIEFINDER_TEST_URL);
  if (!found) throw new Error('The app has no test server');
  return found;
}

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const answer = await client!.callTool({ name, arguments: args });
  const [first] = answer.content as { type: string; text: string }[];
  return { isError: !!answer.isError, value: answer.isError ? first?.text : JSON.parse(first?.text ?? 'null') };
};

test.describe('with the test server', () => {
  test.beforeEach(async () => {
    running = await launchApp({ env: { MOVIEFINDER_TEST_TOKEN: TOKEN } });
    url = await findUrl(running.app);
    client = new Client({ name: 'acceptance', version: '1' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        requestInit: { headers: { authorization: `Bearer ${TOKEN}` } },
      }),
    );
  });
  test.afterEach(async () => {
    await client?.close().catch(() => undefined);
    await running.app.close().catch(() => undefined);
  });

  test('DEV-14: a direct call changes what the user sees', async () => {
    expect(await call('open_view', { view: 'watchlist' })).toMatchObject({ isError: false, value: { view: 'watchlist' } });
    await expect(running.window.getByRole('heading', { name: 'Your watchlist' })).toBeVisible();
    expect((await call('get_view_state')).value).toMatchObject({ view: 'watchlist', shown: 0 });
  });

  test('DEV-14: a click is visible to a direct call', async () => {
    await running.window.getByRole('button', { name: 'Watched', exact: true }).click();
    await expect.poll(async () => (await call('get_view_state')).value).toMatchObject({ view: 'watched' });
  });

  test('DEV-14: a direct call sets the filters', async () => {
    const cards = running.window.getByRole('article');
    expect((await call('set_filters', { hideStore: true })).value.filters.hideStore).toBe(true);
    await expect(running.window.getByRole('checkbox', { name: 'Hide rent or buy' })).toBeChecked();
    await expect(cards).toHaveCount(2);
    expect((await call('set_filters', { kind: 'series' })).isError).toBe(false);
    await expect(cards).toHaveCount(1);
    await running.window.getByRole('checkbox', { name: 'Hide rent or buy' }).uncheck();
    await expect
      .poll(async () => (await call('get_view_state')).value)
      .toMatchObject({ shown: 1, filters: { kind: 'series', hideStore: false } });
    await call('clear_filters');
    await call('set_order', { by: 'title', down: true });
    await expect(cards.first()).toHaveAccessibleName('Saved title 00003');
    await call('open_title', { id: '2' });
    await expect(running.window.getByRole('heading', { name: 'Saved title 00002' })).toBeVisible();
    expect((await call('set_filters', { kind: 'song' })).isError).toBe(true);
  });

  test('DEV-14: commands are offered as tools', async () => {
    const names = (await client!.listTools()).tools.map((tool) => tool.name);
    expect(names).toEqual(expect.arrayContaining(['get_app_info', 'open_view', 'get_view_state']));
    const shown = await running.window.getByText(/^Version /).textContent();
    expect(`Version ${(await call('get_app_info')).value.version}`).toBe(shown);
  });

  test('Security: the test server refuses strangers', async () => {
    const status = (host: string, headers: Record<string, string>) =>
      new Promise<number | string>((done) => {
        const { port, pathname } = new URL(url);
        const sent = request({ host, port, path: pathname, method: 'POST', headers, timeout: 2000 }, (response) => {
          response.resume();
          done(response.statusCode ?? 0);
        });
        sent.on('error', (error: NodeJS.ErrnoException) => done(error.code ?? 'error'));
        sent.on('timeout', () => sent.destroy(new Error('timeout')));
        sent.end('{}');
      });
    const auth = { authorization: `Bearer ${TOKEN}` };
    expect(await status('127.0.0.1', {})).toBe(401);
    expect(await status('127.0.0.1', { authorization: 'Bearer wrong' })).toBe(401);
    expect(await status('127.0.0.1', { ...auth, host: 'example.com' })).toBe(403);

    const outside = Object.values(networkInterfaces())
      .flat()
      .find((address) => address && !address.internal && address.family === 'IPv4');
    if (outside) expect(await status(outside.address, auth)).toBe('ECONNREFUSED');
  });
});

test('Security: the test server stays off without a token', async () => {
  const quiet = await launchApp();
  expect(await quiet.app.evaluate(() => process.env.MOVIEFINDER_TEST_URL)).toBeUndefined();
  await quiet.app.close();
});

test('Security: a release build has no test server', () => {
  const out = temporaryFolder();
  execFileSync('npx', ['electron-vite', 'build', '--outDir', out], { cwd: APP_ROOT, stdio: 'ignore' });
  const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((entry) => /\.c?js$/.test(entry.name));
  expect(files.length).toBeGreaterThan(2);
  for (const file of files) {
    const text = readFileSync(join(file.parentPath, file.name), 'utf8');
    expect(text, file.name).not.toMatch(/test-server|MOVIEFINDER_(USER_DATA|TEST|CATALOGUE_URL|SCORES_URL|SECURITY_TOOL|POSTER_ORIGIN)/);
  }
});
