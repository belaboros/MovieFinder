import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { app, ipcMain, shell, type BrowserWindow } from 'electron';
import { CHANNEL, type ViewState } from '../bridge/contract.ts';
import { parseViewState } from '../bridge/view-state.ts';
import { FIRST_ORDER, NO_FILTERS } from '../domain/browse.ts';
import { appInfoCommand } from '../commands/app-info.ts';
import { createRegistry, type Registry } from '../commands/registry.ts';
import type { Posters } from '../posters/posters.ts';
import { connect, type Addresses } from './connect.ts';
import { setMenu } from './menu.ts';
import { runSmokeTest, SMOKE_OPTION } from './smoke.ts';
import { bringToFront, openWindow, registerPages, servePages } from './window.ts';

let window: BrowserWindow | undefined;
let viewState: ViewState = { view: 'browse', filters: NO_FILTERS, order: FIRST_ORDER, open: null, shown: 0 };
let screenIsDrawn = () => {};
const firstScreen = new Promise<void>((done) => (screenIsDrawn = done));
const isSmokeTest = process.argv.includes(SMOKE_OPTION);

const NOWHERE = 'http://127.0.0.1:9';

/** Tests and the start check must never reach the real services or the user's Keychain. */
function addresses(): Addresses {
  const safe = { catalogueUrl: NOWHERE, scoresUrl: NOWHERE, securityTool: '/nowhere/security', posterOrigin: NOWHERE };
  if (__TEST_BUILD__) {
    return {
      catalogueUrl: process.env.MOVIEFINDER_CATALOGUE_URL ?? safe.catalogueUrl,
      scoresUrl: process.env.MOVIEFINDER_SCORES_URL ?? safe.scoresUrl,
      securityTool: process.env.MOVIEFINDER_SECURITY_TOOL ?? safe.securityTool,
      posterOrigin: process.env.MOVIEFINDER_POSTER_ORIGIN ?? safe.posterOrigin,
    };
  }
  return isSmokeTest ? safe : {};
}

const HOUR = 60 * 60 * 1000;

function connectBridge(): { registry: Registry; posters: Posters } {
  const { commands, sync, posters, close } = connect({
    folder: app.getPath('userData'),
    addresses: addresses(),
    onStatus: (status) => window?.webContents.send(CHANNEL.syncStatus, status),
    openInBrowser: (address) => shell.openExternal(address),
  });
  sync.tidyUp();
  sync.resume();
  setInterval(() => {
    sync.tidyUp();
    sync.resume();
  }, HOUR);
  const registry = createRegistry([appInfoCommand({ name: app.name, version: app.getVersion() }), ...commands]);
  ipcMain.handle(CHANNEL.invoke, (_event, name: unknown, input: unknown) =>
    typeof name === 'string' ? registry.invoke(name, input) : { ok: false, error: 'The command name must be text' },
  );
  ipcMain.on(CHANNEL.viewState, (_event, state: unknown) => {
    viewState = parseViewState(state) ?? viewState;
    screenIsDrawn();
  });
  // A job that still runs would write to the closed file, so it is told to stop. It continues at the next start.
  app.on('will-quit', () => {
    void sync.stop();
    close();
  });
  return { registry, posters };
}

/** Lets Claude call the app directly. Vite removes this function from release builds. */
async function openTestServer(registry: Registry): Promise<void> {
  const token = process.env.MOVIEFINDER_TEST_TOKEN;
  if (!token) return;
  const { startTestServer } = await import('../test-server/server.ts');
  const { url } = await startTestServer({
    registry,
    token,
    port: Number(process.env.MOVIEFINDER_TEST_PORT ?? 0),
    currentView: () => viewState,
    sendViewAction: (action) => window?.webContents.send(CHANNEL.viewAction, action),
  });
  process.env.MOVIEFINDER_TEST_URL = url;
  console.log(`test-server ${url}`);
}

async function start(): Promise<void> {
  await app.whenReady();
  setMenu();
  const { registry, posters } = connectBridge();
  servePages(posters);
  if (__TEST_BUILD__) await openTestServer(registry);
  window = openWindow();
  if (isSmokeTest) {
    void runSmokeTest({ firstScreen, version: app.getVersion(), print: console.log, exit: (code) => app.exit(code) });
  }
}

registerPages();
// The start check must not touch the user's data or meet a running copy.
if (isSmokeTest) app.setPath('userData', mkdtempSync(join(tmpdir(), 'moviefinder-smoke-')));
if (__TEST_BUILD__ && process.env.MOVIEFINDER_USER_DATA) {
  app.setPath('userData', process.env.MOVIEFINDER_USER_DATA);
}
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => window && bringToFront(window));
  // A click on the Dock icon, or opening the running app again from Finder or Spotlight.
  app.on('activate', () => window && bringToFront(window));
  // The usual Mac habit is to stay open without a window. MovieFinder ends instead, as with Cmd+Q.
  app.on('window-all-closed', () => app.quit());
  void start();
} else {
  app.quit();
}
